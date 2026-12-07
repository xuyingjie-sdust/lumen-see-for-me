"""Snapshot MiniMax plan quota (percent remaining) into quota.jsonl. Prints only percentages."""
import json, os, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
req = urllib.request.Request('https://api.minimaxi.com/v1/api/openplatform/coding_plan/remains',
                             headers={'Authorization': 'Bearer ' + os.environ['MCODE_PROVIDER_API_KEY']})
d = json.load(urllib.request.urlopen(req, timeout=30))
rows = [{k: m.get(k) for k in ('model_name', 'current_interval_remaining_percent', 'current_weekly_remaining_percent',
                               'current_interval_usage_count', 'current_weekly_usage_count')} for m in d.get('model_remains', [])]
rec = {'t': time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'note': os.environ.get('QNOTE', ''), 'remains': rows}
open(os.path.join(HERE, 'quota.jsonl'), 'a').write(json.dumps(rec) + '\n'); print(json.dumps(rec))
