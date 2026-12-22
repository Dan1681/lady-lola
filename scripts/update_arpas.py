"""Recupera il bollettino marino ARPAS senza pubblicare copie obsolete o parziali."""
import datetime as dt
import json
import re
import time
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

URL = 'https://www.sar.sardegna.it/servizi/meteo/prevmare_new.asp'
OUT = Path(__file__).resolve().parents[1] / 'data' / 'arpas_mare.json'
UTC = dt.timezone.utc
ROME = ZoneInfo('Europe/Rome')
MONTHS = dict(zip('gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split(), range(1, 13)))
SLOTS = ['00:00-06:00', '06:00-12:00', '12:00-18:00', '18:00-24:00']
ZONES = {'60 N', '60 NW', '61 NE', '62 W', '63 SE', '64 S', '64 SW'}
ZONE = r'(?:60\s+NW|60\s+N|61\s+NE|62\s+W|63\s+SE|64\s+SW|64\s+S)'
STATE = r'(?:Molto\s+mosso|Poco\s+mosso|Calmo|Quasi\s+calmo|Mosso|Agitato|Molto\s+agitato|Grosso|Molto\s+grosso|Tempestoso|N\.D\.)'
NUM = r'(?:\d+(?:[.,]\d+)?|N\.D\.)'
DIRECTION = r'(?:N|NE|E|SE|S|SO|O|NO|N\.D\.)'
ROW = re.compile(rf'(?<!\w)(?P<zone>{ZONE})\s+(?P<h1>{NUM})\s+(?P<d1>{NUM})\s+(?P<t1>{NUM})\s+(?P<dir1>{DIRECTION})\s+(?P<state1>{STATE})\s+(?P<h2>{NUM})\s+(?P<d2>{NUM})\s+(?P<t2>{NUM})\s+(?P<dir2>{DIRECTION})\s+(?P<state2>{STATE})(?!\w)', re.I)
DAY = re.compile(r'Previsione\s+per\s+\w+\s+(\d{1,2})\s+(\w+)\s+(\d{4})', re.I)
HALF = re.compile(r'Zona\s+(00:00\s*[-–]\s*06:00|12:00\s*[-–]\s*18:00)', re.I)


class PageText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.hidden += 1

    def handle_endtag(self, tag):
        if tag in ('script', 'style') and self.hidden:
            self.hidden -= 1

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def extract(html):
    parser = PageText()
    parser.feed(html)
    parser.close()
    return extract_text(' '.join(parser.parts))


def extract_text(text):
    raw = re.sub(r'\s+', ' ', text)
    emitted = re.search(r'Emissione\s+del\s+(\d{2}/\d{2}/\d{4})\s+(\d{2}:\d{2}:\d{2})', raw)
    if not emitted:
        raise ValueError('Data emissione ARPAS non trovata')
    issued = dt.datetime.strptime(' '.join(emitted.groups()), '%d/%m/%Y %H:%M:%S').isoformat()
    day_matches = list(DAY.finditer(raw))
    dates, forecasts = [], []
    for j, day_match in enumerate(day_matches):
        d, month, y = day_match.groups()
        if month.lower() not in MONTHS:
            raise ValueError('Mese ARPAS non riconosciuto')
        date = dt.date(int(y), MONTHS[month.lower()], int(d))
        dates.append(date)
        section = raw[day_match.end():day_matches[j+1].start() if j+1 < len(day_matches) else len(raw)]
        half_matches = list(HALF.finditer(section))
        if len(half_matches) != 2 or not half_matches[0].group(1).startswith('00') or not half_matches[1].group(1).startswith('12'):
            raise ValueError(f'Tabelle orarie mancanti o duplicate: {date}')
        for k, half_match in enumerate(half_matches):
            table = section[half_match.end():half_matches[k+1].start() if k+1 < len(half_matches) else len(section)]
            seen = set()
            for match in ROW.finditer(table):
                zone = ' '.join(match.group('zone').split()).upper()
                if zone in seen:
                    raise ValueError(f'Zona duplicata: {date} {zone}')
                seen.add(zone)
                for n in (1, 2):
                    h, douglas, period = (match.group(f'{v}{n}') for v in ('h','d','t'))
                    if 'N.D.' in (h.upper(), douglas.upper(), period.upper()):
                        # Nessuna altezza inventata: le fasce N.D. restano assenti.
                        continue
                    hx, state, t = float(h.replace(',','.')), float(douglas.replace(',','.')), float(period.replace(',','.'))
                    if not (0 <= hx <= 30 and state.is_integer() and 0 <= state <= 9 and 0 <= t <= 30):
                        raise ValueError(f'Valori fuori intervallo: {date} {zone}')
                    forecasts.append(dict(date=date.isoformat(),zone=zone,slot=SLOTS[k*2+n-1],hx_m=hx,douglas=int(state),period_s=t,
                        direction=match.group(f'dir{n}').upper(),sea_state=' '.join(match.group(f'state{n}').split())))
            if seen != ZONES:
                raise ValueError(f'Tabella ARPAS incompleta: {date} (zone mancanti: {sorted(ZONES-seen)})')
    issue_day = dt.datetime.fromisoformat(issued).date()
    if len(dates) < 2 or dates[0] != issue_day or any(b-a != dt.timedelta(days=1) for a,b in zip(dates, dates[1:])):
        raise ValueError('Orizzonte del bollettino ARPAS incompleto o incoerente con emissione')
    if len(forecasts) < 28:
        raise ValueError(f'ARPAS: solo {len(forecasts)} previsioni con valori disponibili')
    return dict(source='ARPAS Sardegna',source_url=URL,issued_at=issued,
        fetched_at=dt.datetime.now(UTC).isoformat(),
        note='Hx = altezza massima dell’onda, NON altezza significativa; zone marine ampie.',
        forecasts=sorted(forecasts,key=lambda x:(x['date'],x['slot'],x['zone'])))


def issue_instants(value):
    """Il sito non dichiara il fuso: considera UTC e ora civile italiana."""
    stamp = dt.datetime.fromisoformat(value)
    if stamp.tzinfo:
        return [stamp.astimezone(UTC)]
    candidates = {stamp.replace(tzinfo=UTC)}
    for fold in (0, 1):
        instant = stamp.replace(tzinfo=ROME, fold=fold).astimezone(UTC)
        if instant.astimezone(ROME).replace(tzinfo=None) == stamp:
            candidates.add(instant)
    return sorted(candidates)


def assert_fresh(result, now=None):
    now = now or dt.datetime.now(UTC)
    ages = [(now - stamp).total_seconds() for stamp in issue_instants(result['issued_at'])]
    if not all(-7200 <= age <= 86400 for age in ages):
        raise ValueError('Emissione ARPAS oltre 24 ore, futura o con fuso non verificabile: non pubblicata')


def meaningful_payload(data):
    return {key: value for key, value in data.items() if key != 'fetched_at'}


def save_if_changed(result, path=OUT, now=None):
    assert_fresh(result, now)
    try:
        previous = json.loads(path.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        previous = None
    if isinstance(previous, dict):
        if meaningful_payload(previous) == meaningful_payload(result):
            print('Bollettino invariato: nessun nuovo commit.')
            return False
        # Le date senza fuso dello stesso editore sono confrontate come riportate.
        if isinstance(previous.get('issued_at'), str):
            prev = dt.datetime.fromisoformat(previous['issued_at'])
            curr = dt.datetime.fromisoformat(result['issued_at'])
            if prev.tzinfo != curr.tzinfo:
                if max(issue_instants(result['issued_at'])) < min(issue_instants(previous['issued_at'])):
                    raise ValueError('Emissione precedente a quella salvata')
            elif curr < prev:
                raise ValueError('Emissione precedente a quella salvata')
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(path)
    return True


def download():
    req = Request(URL, headers={'User-Agent':'Mozilla/5.0 (compatible; LadyLola/5.0.2)', 'Cache-Control':'no-cache', 'Pragma':'no-cache'})
    with urlopen(req, timeout=30) as response:
        payload = response.read(3_000_001)
        if len(payload) > 3_000_000:
            raise ValueError('Risposta ARPAS troppo grande')
        charset = response.headers.get_content_charset()
    for encoding in (charset, 'utf-8', 'cp1252'):
        if encoding:
            try:
                return payload.decode(encoding)
            except (UnicodeError, LookupError):
                continue
    raise ValueError('Codifica ARPAS non riconosciuta')


def main(fetch=download, sleep=time.sleep, path=OUT, now=None):
    waits = (0, 20, 45)
    for attempt, delay in enumerate(waits, 1):
        if delay:
            sleep(delay)
        try:
            result = extract(fetch())
            checked_at = now or dt.datetime.now(UTC)
            assert_fresh(result, checked_at)
            result['fetched_at'] = checked_at.isoformat()
            changed = save_if_changed(result, path, checked_at)
            print(f'ARPAS emissione {result["issued_at"]}: {len(result["forecasts"])} previsioni; ' + ('salvate' if changed else 'già presenti'))
            return
        except (OSError, ValueError) as error:
            print(f'Tentativo {attempt}/{len(waits)}: {error}', flush=True)
            if attempt == len(waits):
                raise SystemExit('ARPAS non aggiornata: copia precedente conservata') from error


if __name__ == '__main__':
    main()
