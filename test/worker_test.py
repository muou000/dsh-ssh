import io
import runpy
import unittest
from pathlib import Path
from unittest.mock import patch

worker = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'lib' / 'remote.py'))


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
