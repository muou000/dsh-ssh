import io
import runpy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

worker = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'lib' / 'remote.py'))


class ExecTest(unittest.TestCase):
    def execute(self, root, command, stdin="", seconds=5):
        return worker['handle'](dict(binding=dict(mode='remote', remoteRoot=root), action='exec',
                                     command=command, stdin=stdin, timeoutSeconds=seconds))

    def test_command_and_literal_input(self):
        with tempfile.TemporaryDirectory() as root:
            data = '你好\n$HOME; $(pwd)'
            r = self.execute(root, 'cat > result; cat result; printf error >&2; exit 7', data)
            self.assertEqual((Path(root) / 'result').read_text(encoding='utf-8'), data)
            self.assertEqual((r['stdout'], r['stderr'], r['exitCode']), (data, 'error', 7))
            self.assertFalse(r['timedOut'])

    def test_drains_both_pipes(self):
        with tempfile.TemporaryDirectory() as root:
            r = self.execute(root, 'yes x | head -c 100000; yes y | head -c 100000 >&2')
            for name in ['stdout', 'stderr']:
                self.assertEqual(len(r[name]), worker['TEXT_LIMIT'])
                self.assertTrue(r[name + 'Truncated'])
            self.assertEqual(r['exitCode'], 0)

    def test_timeout(self):
        with tempfile.TemporaryDirectory() as root:
            r = self.execute(root, 'printf started; sleep 10', seconds=1)
            self.assertEqual(r['stdout'], 'started')
            self.assertTrue(r['timedOut'])
            self.assertIsNone(r['exitCode'])

class BrowseTest(unittest.TestCase):
    def test_utf8_across_both_thirds_and_page_end(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / 'sample'
            limit = worker['TEXT_LIMIT']
            for token in ('界'.encode(), '🌍'.encode(), b'\xe4\xb8!'):
                for cut in range(1, len(token)):
                    data = b''
                    for boundary in (limit // 3, limit * 2 // 3, limit):
                        data = data.ljust(boundary - cut, b'a') + token
                    path.write_bytes(data)
                    page = worker['browse'](root, 'sample', 'read', 1)
                    self.assertEqual(page['nextOffset'], limit - cut)
                    tail = worker['browse'](root, 'sample', 'read', 1, page['nextOffset'])
                    self.assertEqual(page['text'] + tail['text'], data.decode('utf-8', 'replace'))
                    self.assertFalse(tail['truncated'])

    def test_multibyte_prefix_and_split_sequence(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / 'sample'
            split = worker['TEXT_LIMIT'] * 9 // 16
            for token in ('界'.encode(), '🌍'.encode(), b'\xe4\xb8!'):
                for cut in range(1, len(token)):
                    prefix = '中'.encode().ljust(split - cut, b'a')
                    data = (prefix + token).ljust(worker['TEXT_LIMIT'] - cut, b'b') + token + b'end'
                    path.write_bytes(data)
                    page = worker['browse'](root, 'sample', 'read', 1)
                    tail = worker['browse'](root, 'sample', 'read', 1, page['nextOffset'])
                    self.assertEqual(page['text'] + tail['text'], data.decode('utf-8', 'replace'))
                    self.assertFalse(tail['truncated'])

    def test_utf8_split_at_midpoint_and_page_boundary(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / 'sample'
            half = worker['TEXT_LIMIT'] // 2
            for token in ('界'.encode(), '🌍'.encode(), b'\xe4\xb8!'):
                for cut in range(1, len(token)):
                    block = b'a' * (half - cut) + token + b'b' * (half - len(token))
                    data = block + token + b'end'
                    path.write_bytes(data)
                    first = worker['browse'](root, 'sample', 'read', 1)
                    second = worker['browse'](root, 'sample', 'read', 1, first['nextOffset'])
                    self.assertEqual(first['text'] + second['text'], data.decode('utf-8', 'replace'))
                    self.assertFalse(second['truncated'])

    def test_size_hint_does_not_hide_data_or_exceed_page_limit(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / 'sample'
            limit = worker['TEXT_LIMIT']
            for size in (0, 5, limit + 10):
                path.write_bytes(b'x' * size)
                with patch('os.fstat') as fstat:
                    fstat.return_value.st_mode = path.stat().st_mode
                    fstat.return_value.st_size = 0
                    page = worker['browse'](root, 'sample', 'read', 1)
                self.assertEqual(page['text'], 'x' * min(size, limit))
                self.assertEqual(page.get('nextOffset'), limit if size > limit else None)
            self.assertEqual(worker['browse'](root, 'sample', 'read', 1, limit)['text'], 'x' * 10)

    def test_lookahead_is_not_part_of_the_page(self):
        with tempfile.TemporaryDirectory() as root:
            limit = worker['TEXT_LIMIT']
            path = Path(root) / 'sample'
            for extra in (b'\x00', b'\n'):
                path.write_bytes(b'x' * limit + extra)
                page = worker['browse'](root, 'sample', 'read', 1)
                self.assertEqual(page['nextOffset'], limit)
                self.assertEqual(page['text'], 'x' * limit)
            path.write_bytes(b'x' * (limit - 1) + b'\x00')
            with self.assertRaisesRegex(ValueError, 'binary file'):
                worker['browse'](root, 'sample', 'read', 1)

    def test_read_pages_across_buffer_thresholds(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / 'sample'
            for size in (4095, 4096, 4097, 32767, 32768, 32769):
                with self.subTest(size=size):
                    data = b'a\r\nb\n' + b'x' * (size - 5)
                    path.write_bytes(data)
                    first = worker['browse'](root, 'sample', 'read', 2)
                    self.assertEqual(first['text'], 'a\r\nb\n')
                    self.assertEqual(first['nextOffset'], 5)
                    last = worker['browse'](root, 'sample', 'read', 2, first['nextOffset'])
                    self.assertEqual(last['text'].encode(), data[5:])
                    self.assertFalse(last['truncated'])

    def test_directory_pages(self):
        with tempfile.TemporaryDirectory() as root:
            for name in 'abcde':
                (Path(root) / name).touch()
            names = []
            for offset in (0, 2, 4):
                page = worker['browse'](root, '.', 'list', 2, offset)
                names.extend(item['name'] for item in page['entries'])
                self.assertEqual(page.get('nextOffset'), offset + 2 if offset < 4 else None)
            self.assertEqual(sorted(names), list('abcde'))

    def test_utf8_and_line_pages(self):
        with tempfile.TemporaryDirectory() as root:
            text = '界' * 12000 + '\nsecond\nlast'
            (Path(root) / 'data').write_text(text, encoding='utf-8')
            def read(offset):
                return worker['browse'](root, 'data', 'read', 1, offset)
            page = read(0)
            chunks = [page['text']]
            while page['truncated']:
                self.assertLess(len(chunks), 4)
                page = read(page['nextOffset'])
                chunks.append(page['text'])
            self.assertEqual(''.join(chunks), text)
            self.assertNotIn('nextOffset', page)
            for value in [-1, True, 1.5, 2**53, 50000]:
                with self.assertRaises(ValueError):
                    read(value)


class ServiceOutputTest(unittest.TestCase):
    def command(self, name, output):
        with patch('subprocess.Popen') as popen:
            process = popen.return_value.__enter__.return_value
            process.stdout = io.BytesIO(output)
            process.wait.return_value = 0
            return worker['service_command']([name])

    def test_journal_keeps_latest_utf8_text(self):
        data = b'oldest\n' + ('\u754c' * 40000).encode() + b'newest\n'
        reply = self.command('journalctl', data)
        self.assertTrue(reply['truncated'])
        self.assertLessEqual(len(reply['text'].encode()), worker['TEXT_LIMIT'])
        self.assertNotIn('\ufffd', reply['text'])
        self.assertTrue(reply['text'].endswith('newest\n'))

    def test_limits_are_preserved(self):
        self.assertEqual(self.command('journalctl', b'log'), {'text': 'log', 'truncated': False})
        with self.assertRaisesRegex(ValueError, 'journal output too large'):
            self.command('journalctl', b'x' * (2 * 1024 * 1024 + 1))
        with self.assertRaisesRegex(ValueError, 'service output too large'):
            self.command('systemctl', b'x' * (worker['TEXT_LIMIT'] + 1))


if __name__ == '__main__':
    unittest.main()
