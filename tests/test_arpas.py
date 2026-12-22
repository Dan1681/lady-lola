import datetime as dt
import tempfile
import unittest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import update_arpas as arpas

NOW = dt.datetime(2026, 12, 22, 10, 0, tzinfo=dt.timezone.utc)

def fixture(issue='22/12/2026 08:13:37', missing=False, nd=False):
    chunks = [f'<h2>Emissione del {issue}</h2>']
    for day in (22, 23):
        chunks.append(f'<h3>Previsione per martedì {day} dicembre 2026</h3>')
        for half in ('00:00-06:00 06:00-12:00', '12:00-18:00 18:00-24:00'):
            chunks.append(f'<h4>Zona {half}</h4>')
            for zone in sorted(arpas.ZONES):
                if missing and day == 23 and zone == '64 SW':
                    continue
                values = 'N.D. N.D. N.D. N.D. N.D.' if nd and day == 22 and zone == '60 N' else '0.50 2 4.00 O Poco mosso'
                chunks.append(f'<tr><td>{zone}</td><td>{values}</td><td>0.70 3 4.50 NE Mosso</td></tr>')
    return '\n'.join(chunks)

class ArpasTests(unittest.TestCase):
    def test_extract(self):
        d = arpas.extract(fixture())
        self.assertEqual(len(d['forecasts']), 56)
        self.assertEqual(d['issued_at'], '2026-12-22T08:13:37')
        self.assertEqual(d['forecasts'][0]['hx_m'], 0.5)
        arpas.assert_fresh(d, NOW)

    def test_missing_table_rejected(self):
        with self.assertRaises(ValueError):
            arpas.extract(fixture(missing=True))

    def test_nd_not_zero(self):
        d = arpas.extract(fixture(nd=True))
        self.assertEqual(len(d['forecasts']), 54)
        self.assertFalse(any(x['hx_m']==0 for x in d['forecasts']))

    def test_invalid_freshness(self):
        for stamp in ('2026-12-20T08:00:00','2026-12-22T18:00:00','2026-12-21T09:30:00'):
            with self.assertRaises(ValueError):
                arpas.assert_fresh({'issued_at':stamp}, NOW)

    def test_retry_and_keep_previous(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'data.json'
            attempts, sleeps = [], []
            def fetch():
                attempts.append(1)
                if len(attempts) < 3:
                    raise OSError('Errore di rete simulato')
                return fixture()
            arpas.main(fetch, sleeps.append, path, NOW)
            self.assertEqual(sleeps, [20,45])
            saved = path.read_bytes()
            with self.assertRaises(SystemExit):
                arpas.main(lambda:'<html>Errore</html>', lambda _:None, path, NOW)
            self.assertEqual(saved, path.read_bytes())

    def test_no_downgrade_and_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/'data.json'
            data = arpas.extract(fixture())
            self.assertTrue(arpas.save_if_changed(data,path,NOW))
            saved = path.read_bytes()
            self.assertFalse(arpas.save_if_changed({**data,'fetched_at':'2026-12-22T11:00:00+00:00'},path,NOW))
            with self.assertRaises(ValueError):
                arpas.save_if_changed({**data,'issued_at':'2026-12-22T07:00:00'},path,NOW)
            self.assertEqual(saved, path.read_bytes())

if __name__ == '__main__':
    unittest.main()
