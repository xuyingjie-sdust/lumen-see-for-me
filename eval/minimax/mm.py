"""Tiny MiniMax client. Reads the key from MCODE_PROVIDER_API_KEY; never logs it.
Every call is appended to eval/minimax/calls.jsonl (endpoint, model, usage, ms) for spend tracking."""
import json, os, time, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.environ.get('MINIMAX_BASE', 'https://api.minimaxi.com')
KEY = os.environ.get('MCODE_PROVIDER_API_KEY', '')

def _post(path, body, timeout=180):
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), method='POST',
                                 headers={'Authorization': f'Bearer {KEY}', 'Content-Type': 'application/json'})
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            out = json.load(r); status = r.status
    except urllib.error.HTTPError as e:
        out = {'http_error': e.code, 'body': e.read().decode(errors='replace')[:500]}; status = e.code
    ms = int((time.time() - t0) * 1000)
    with open(os.path.join(HERE, 'calls.jsonl'), 'a') as f:
        f.write(json.dumps({'t': time.strftime('%Y-%m-%dT%H:%M:%S%z'), 'base': BASE, 'path': path, 'model': body.get('model'),
                            'n': body.get('n', 1), 'status': status, 'ms': ms, 'usage': out.get('usage'),
                            'base_resp': out.get('base_resp')}) + '\n')
    return out

def chat(model, messages, **kw):
    return _post('/v1/chat/completions', {'model': model, 'messages': messages, **kw})

def image(prompt, **kw):
    return _post('/v1/image_generation', {'model': 'image-01', 'prompt': prompt, **kw})
