"""Linux worker streamed over OpenSSH. Runs once with the bound user's permissions."""
import codecs
import contextlib
import fcntl
import hashlib
import json
import os
import re
import selectors
import shutil
import signal
import socket
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import uuid

DIR = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
MARKER = '.dsh-ssh-owner-v1'
SIGNATURE = b'dsh-ssh deployment root v1\n'
TEXT_LIMIT = 32768
ARCHIVE_LIMIT = 192 * 1024 * 1024
CONTENT_LIMIT = 128 * 1024 * 1024
FILE_LIMIT = 32 * 1024 * 1024
ENTRY_LIMIT = 8193  # local 8192-entry limit plus tar's root ./ entry


def require(condition, message):
    if not condition:
        raise ValueError(message)


@contextlib.contextmanager
def directory(path, create=False):
    """Pin each directory on the way down, including the binding root."""
    fd = os.open('/', DIR)
    try:
        for name in path.split('/'):
            if not name:
                continue
            if create:
                try:
                    os.mkdir(name, 0o700, dir_fd=fd)
                except FileExistsError:
                    pass
            child = os.open(name, DIR, dir_fd=fd)
            os.close(fd)
            fd = child
        yield fd
    finally:
        os.close(fd)


def _load_page(root, path, action, lines, offset):
    """Return a directory listing or bounded file bytes, including lookahead."""
    require(type(offset) is int and 0 <= offset <= 2**53 - 1, 'invalid offset')
    require(isinstance(path, str) and len(os.fsencode(path)) <= 4096 and '..' not in path.split('/'), 'invalid path')
    candidate = os.path.normpath(os.path.join(root, path))
    require(os.path.commonpath([root, candidate]) == root, 'path outside binding root')
    with directory(root) as root_fd:
        # Follow symlinks (including current) only to an in-root location. The
        # subsequent descriptor-relative walk refuses symlinks at every step.
        target = os.path.realpath(candidate)
        require(os.path.commonpath([root, target]) == root, 'path outside binding root')
        fd = os.dup(root_fd)
        try:
            parts = [p for p in os.path.relpath(target, root).split('/') if p != '.']
            for i, name in enumerate(parts):
                flags = os.O_PATH | os.O_NOFOLLOW if i == len(parts) - 1 else DIR
                child = os.open(name, flags, dir_fd=fd)
                os.close(fd)
                fd = child
            pinned = '/proc/self/fd/%d' % fd
            info = os.fstat(fd)
            mode = info.st_mode
            if action == 'list':
                require(stat.S_ISDIR(mode), 'expected a directory')
                entries = []
                with os.scandir(pinned) as scan:
                    for index, entry in enumerate(scan):
                        if index < offset:
                            continue
                        if len(entries) == lines:
                            return dict(path=path, entries=entries, truncated=True, nextOffset=index)
                        kind = 'link' if entry.is_symlink() else 'directory' if entry.is_dir(follow_symlinks=False) else 'file' if entry.is_file(follow_symlinks=False) else 'other'
                        entries.append(dict(name=entry.name, type=kind))
                return dict(path=path, entries=entries, truncated=False)
            require(stat.S_ISREG(mode), 'expected a regular file')
            # Only one bounded page is needed; keep short-read handling without a full read-ahead buffer.
            with open(pinned, 'rb', buffering=512) as stream:
                if offset:
                    require(offset <= info.st_size, 'offset past end of file')
                    stream.seek(offset)
                # Size is a hint: a growing file or procfs can return more data.
                first = min(max(0, info.st_size - offset), TEXT_LIMIT) + 1
                del info
                raw = stream.read(first)
                if len(raw) == first and first <= TEXT_LIMIT:
                    raw += stream.read(TEXT_LIMIT + 1 - first)
                return raw
        finally:
            os.close(fd)


def browse(root, path, action, lines, offset=0):
    raw = _load_page(root, path, action, lines, offset)
    if action == 'list':
        return raw
    limit = min(len(raw), TEXT_LIMIT)
    require(raw.find(b'\x00', 0, limit) < 0, 'binary file')
    end = 0
    for _ in range(lines):
        newline = raw.find(b'\n', end, limit)
        if newline < 0:
            end = limit
            break
        end = newline + 1
    text = memoryview(raw)[:end]
    final = len(raw) <= TEXT_LIMIT
    if end >= 8192 and not raw.isascii():
        # Resume at the last complete character across the two internal cuts.
        decoded, consumed = codecs.utf_8_decode(text[:end // 3], 'replace', False)
        middle, used = codecs.utf_8_decode(text[consumed:end * 2 // 3], 'replace', False)
        decoded += middle
        consumed += used
        del middle
        tail, used = codecs.utf_8_decode(text[consumed:], 'replace', final)
        decoded += tail
        consumed += used
    else:
        decoded, consumed = codecs.utf_8_decode(text, 'replace', final)
    result = dict(path=path, text=decoded, truncated=consumed < len(raw))
    if result['truncated']:
        result['nextOffset'] = offset + consumed
    return result


def service_command(args):
    # Reading directly from a pipe keeps even a giant journal entry bounded.
    with subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          env=dict(os.environ, SYSTEMD_COLORS='0', LC_ALL='C')) as process:
        try:
            data = process.stdout.read(TEXT_LIMIT + 1)
            truncated = len(data) > TEXT_LIMIT
            if truncated:
                require(args[0] == 'journalctl', 'service output too large')
                size = len(data)
                # journalctl returns the newest records last, in chronological order.
                data = data[-TEXT_LIMIT:]
                while True:
                    more = process.stdout.read(65536)
                    if not more:
                        break
                    size += len(more)
                    require(size <= 2 * 1024 * 1024, 'journal output too large, request fewer lines')
                    data = (data + more)[-TEXT_LIMIT:]
                data = re.sub(br'^[\x80-\xbf]{1,3}', b'', data)
            code = process.wait()
            text = data.decode('utf-8', 'replace')
            require(code == 0, text[:2048] or 'systemd command failed (%d)' % code)
            return dict(text=text, truncated=truncated)
        finally:
            if process.poll() is None:
                process.kill()


def inspect(binding):
    root = binding['remoteRoot']
    try:
        with directory(root) as fd:
            disk = os.fstatvfs(fd)
            exists = True
            try:
                current = os.readlink('current', dir_fd=fd)
            except (OSError, ValueError):
                current = None
    except FileNotFoundError:
        exists, current = False, None
        ancestor = os.path.dirname(root)
        while not os.path.exists(ancestor):
            ancestor = os.path.dirname(ancestor)
        with directory(ancestor) as fd:
            disk = os.fstatvfs(fd)
    with open('/proc/uptime', encoding='ascii') as stream:
        uptime = int(float(stream.readline(128).split()[0]))
    result = dict(hostname=socket.gethostname(), uptimeSeconds=uptime, remoteRoot=root, exists=exists, current=current,
                  disk=dict(totalBytes=disk.f_blocks * disk.f_frsize, availableBytes=disk.f_bavail * disk.f_frsize))
    result['loadAverage'] = os.getloadavg()
    with contextlib.suppress(OSError, ValueError, IndexError):
        with open('/proc/meminfo', encoding='ascii') as stream:
            for line in stream.read(8192).splitlines():
                if line.startswith('MemAvailable:'):
                    result['memoryAvailableBytes'] = int(line.split()[1]) * 1024
                    break
    if binding.get('service'):
        unit = binding['service']
        result['service'] = dict(unit=unit)
        try:
            output = service_command(['systemctl', '--user', '--no-pager', 'show', '--property=LoadState,ActiveState,SubState', '--', unit])
            result['service'].update(line.split('=', 1) for line in output['text'].splitlines() if '=' in line)
        except (OSError, ValueError) as error:
            result['service']['error'] = str(error)[:2048]
    return result


def receive_archive(request, archive):
    expected = request['archiveBytes']
    require(isinstance(expected, int) and 0 < expected <= ARCHIVE_LIMIT, 'invalid archive size')
    remaining, digest = expected, hashlib.sha256()
    while remaining:
        data = sys.stdin.buffer.read(min(65536, remaining))
        require(data, 'incomplete archive')
        archive.write(data)
        digest.update(data)
        remaining -= len(data)
    require(not sys.stdin.buffer.read(1), 'archive longer than expected')
    require(digest.hexdigest() == request['archiveSha256'], 'archive digest mismatch')
    archive.seek(0)


def unpack(archive, release):
    total = 0
    with tarfile.open(fileobj=archive, mode='r:') as package:
        for i, member in enumerate(package):
            require(i < ENTRY_LIMIT, 'too many archive entries')
            name = member.name
            require(len(os.fsencode(name)) <= 4096 and not name.startswith('/') and '..' not in name.split('/'), 'unsafe archive path')
            name = os.path.normpath(name)
            require(member.isdir() or member.type in (tarfile.REGTYPE, tarfile.AREGTYPE), 'archive contains special file')
            path = os.path.join(release, name)
            if member.isdir():
                os.makedirs(path, mode=0o700, exist_ok=True)
                continue
            total += member.size
            require(0 <= member.size <= FILE_LIMIT and total <= CONTENT_LIMIT, 'archive contents too large')
            os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
            with package.extractfile(member) as src, open(path, 'xb') as dest:
                shutil.copyfileobj(src, dest, 65536)
                os.fchmod(dest.fileno(), 0o600 | (member.mode & 0o111))


def own_root(fd):
    info = os.fstat(fd)
    require(info.st_uid == os.geteuid() and not info.st_mode & 0o022, 'deployment root must be owned by SSH user and not group/world-writable')
    try:
        marker_fd = os.open(MARKER, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
    except FileNotFoundError:
        with os.scandir(fd) as entries:
            require(next(entries, None) is None, 'refusing to claim nonempty unmanaged directory')
        marker_fd = os.open(MARKER, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=fd)
        with os.fdopen(marker_fd, 'wb') as marker:
            marker.write(SIGNATURE)
    else:
        with os.fdopen(marker_fd, 'rb') as marker:
            require(stat.S_ISREG(os.fstat(marker_fd).st_mode) and marker.read(len(SIGNATURE) + 1) == SIGNATURE, 'invalid deployment marker')
    try:
        os.mkdir('releases', 0o700, dir_fd=fd)
    except FileExistsError:
        pass


def publish(binding, request):
    root = binding['remoteRoot']
    require(binding['mode'] == 'deploy' and root != '/', 'publish requires deployment binding')
    # Validate every archive byte before claiming or changing the target.
    with tempfile.TemporaryFile() as archive:
        receive_archive(request, archive)
        with directory(root, create=True) as fd:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            own_root(fd)
            releases_fd = os.open('releases', DIR, dir_fd=fd)
            try:
                releases_stat = os.fstat(releases_fd)
                require(releases_stat.st_uid == os.geteuid() and not releases_stat.st_mode & 0o022, 'unsafe releases directory')
                try:
                    previous = os.readlink('current', dir_fd=fd)
                except FileNotFoundError:
                    previous = None
                if previous is not None:
                    require(re.fullmatch(r'releases/[0-9a-f]{32}', previous), 'unmanaged current link')
                    os.close(os.open(previous.split('/')[1], DIR, dir_fd=releases_fd))
                release_id = uuid.uuid4().hex
                relative = 'releases/' + release_id
                release = '/proc/self/fd/%d/%s' % (releases_fd, release_id)
                temp_link = '.current-' + release_id
                os.mkdir(release, 0o700)
                link_created = False
                try:
                    unpack(archive, release)
                    os.symlink(relative, temp_link, dir_fd=fd)
                    link_created = True
                    os.replace(temp_link, 'current', src_dir_fd=fd, dst_dir_fd=fd)
                except BaseException:
                    # If interrupted just after rename, retain the active release.
                    try:
                        active = os.readlink('current', dir_fd=fd) == relative
                    except FileNotFoundError:
                        active = False
                    if not active:
                        shutil.rmtree(release)
                    raise
                finally:
                    if link_created:
                        try:
                            os.unlink(temp_link, dir_fd=fd)
                        except FileNotFoundError:
                            pass
                return dict(release=release_id, current=relative, previous=previous, remoteRoot=root, archiveSha256=request['archiveSha256'])
            finally:
                os.close(releases_fd)


def execute_command(root, request):
    seconds = request.get('timeoutSeconds', 15)
    require(type(seconds) is int and 1 <= seconds <= 20, 'invalid timeout')
    command = request['command']
    require(isinstance(command, str) and command.strip() and '\x00' not in command, 'invalid command')
    outputs = {'stdout': bytearray(), 'stderr': bytearray()}
    result = dict(timedOut=False, exitCode=None)
    with directory(root) as fd, tempfile.TemporaryFile() as source, selectors.DefaultSelector() as poll:
        source.write(request.get('stdin', '').encode('utf-8'))
        source.seek(0)
        proc = subprocess.Popen(['/bin/sh', '-c', command], cwd='/proc/self/fd/%d' % fd,
                                stdin=source, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                start_new_session=True)
        try:
            deadline = time.monotonic() + seconds
            for name in outputs:
                poll.register(getattr(proc, name), selectors.EVENT_READ, name)
            while poll.get_map():
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise subprocess.TimeoutExpired('ssh_exec', seconds)
                for key, _ in poll.select(remaining):
                    chunk = os.read(key.fd, 16384)
                    if not chunk:
                        poll.unregister(key.fd)
                        continue
                    # Keep draining both pipes after the output cap to avoid deadlock.
                    buf = outputs[key.data]
                    buf.extend(chunk[:TEXT_LIMIT + 1 - len(buf)])
            result['exitCode'] = proc.wait(timeout=max(0, deadline - time.monotonic()))
        except subprocess.TimeoutExpired:
            result['timedOut'] = True
        finally:
            if proc.returncode is None:
                with contextlib.suppress(ProcessLookupError):
                    os.killpg(proc.pid, signal.SIGKILL)
                proc.wait()
            proc.stdout.close()
            proc.stderr.close()
    for name, buf in outputs.items():
        truncated = len(buf) > TEXT_LIMIT
        result[name + 'Truncated'] = truncated
        result[name] = codecs.utf_8_decode(buf[:TEXT_LIMIT], 'replace', not truncated)[0]
    return result


def handle(request):
    binding = request['binding']
    root, action = binding['remoteRoot'], request['action']
    require(binding['mode'] in ('deploy', 'remote') and root.startswith('/') and not root.startswith('//') and os.path.normpath(root) == root and '..' not in root.split('/'), 'invalid binding')
    unit = binding.get('service')
    if unit:
        require(re.fullmatch(r'[A-Za-z0-9_:.@\\-]+\.service', unit) and not unit.startswith('-'), 'invalid service')
    lines = request.get('lines', 50)
    require(type(lines) is int and 1 <= lines <= 200, 'lines must be 1..200')
    if action == 'exec':
        return execute_command(root, request)
    if action == 'inspect':
        return inspect(binding)
    if action == 'publish':
        return publish(binding, request)
    if action in ('list', 'read'):
        return browse(root, request['path'], action, lines, request.get('offset', 0))
    require(unit, 'operation requires a bound systemd user service')
    if action == 'logs':
        return dict(service=unit, **service_command(['journalctl', '--user', '--no-pager', '--quiet', '--user-unit=' + unit, '--lines=' + str(lines)]))
    require(action == 'restart', 'unknown remote action')
    service_command(['systemctl', '--user', '--no-pager', 'restart', '--', unit])
    return dict(service=unit, restarted=True)


def timed_out(signum, frame):
    raise TimeoutError('remote operation timed out')


if __name__ == '__main__':
    try:
        signal.signal(signal.SIGALRM, timed_out)
        signal.alarm(170)
        os.umask(0o077)
        request = json.loads(sys.stdin.buffer.readline(32769))
        if request.get('action') != 'publish':
            signal.alarm(25)
        print(json.dumps(handle(request), ensure_ascii=True), flush=True)
    except Exception as error:
        print(str(error)[:2048], file=sys.stderr)
        sys.exit(1)
