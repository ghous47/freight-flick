import urllib.request, json, urllib.error
data = json.dumps({'email': 'test3@test.com', 'password': 'pass'}).encode()
req = urllib.request.Request('http://127.0.0.1:8000/api/register', data=data, headers={'Content-Type': 'application/json'})
try:
    r = urllib.request.urlopen(req)
    print("Success:", r.read())
except urllib.error.HTTPError as e:
    print("HTTPError code:", e.code)
    print("Response:", e.read().decode())
except Exception as e:
    print("Error:", str(e))
