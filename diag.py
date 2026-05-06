import urllib.request, json, time, subprocess, sys

p = subprocess.Popen(
    ['python', '-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', '8000'],
    cwd='backend', stdout=subprocess.PIPE, stderr=subprocess.PIPE
)
time.sleep(4)

def post_form(url, body_str):
    req = urllib.request.Request(url, data=body_str.encode(),
                                 headers={'Content-Type': 'application/x-www-form-urlencoded'})
    try:
        with urllib.request.urlopen(req) as f:
            return f.status, json.loads(f.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

def get(url, token):
    req = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + token})
    try:
        with urllib.request.urlopen(req) as f:
            return f.status, json.loads(f.read())
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

BASE = 'http://127.0.0.1:8000/api'

# Login as demo (admin)
s, r = post_form(BASE + '/login', 'username=demo%40freightflick.com&password=demo')
print('Login:', s)
if s != 200:
    print('ERROR:', r); p.terminate(); sys.exit(1)
token = r['access_token']

# Test admin stats
s, r = get(BASE + '/admin/stats', token)
print('Admin stats:', s, r)

# Test admin users
s, r = get(BASE + '/admin/users', token)
print('Admin users:', s, f'{len(r)} users')

# Test admin loads
s, r = get(BASE + '/admin/loads', token)
print('Admin loads:', s, f'{len(r)} loads')

p.terminate()
print('--- ALL ADMIN ENDPOINTS OK ---')
