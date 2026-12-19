import re

base = r'C:\nt100-codebasemain\umbrella-app\app'
source = open(base + r'\universe-editor.html', encoding='utf-8').read()

main = '''<main style="max-width:1200px;margin:40px auto;padding:20px">
<a href="tools.html">Back to tools</a>
<h1>WWE 2K26 Save Browser</h1>
<p>Read-only. Opens the TCAW/AES-GCM/Oodle save container and lists its members. Nothing is written back to a save.</p>

<section style="border:1px solid #333;border-radius:8px;padding:16px;margin:16px 0">
  <h2 style="margin-top:0">Save key</h2>
  <p id="key-status">Checking...</p>
  <input id="key-input" type="password" placeholder="64 hex characters" style="width:420px;padding:6px" autocomplete="off">
  <button id="key-save">Store key</button>
  <button id="key-clear">Forget key</button>
  <p><small>The key is stored in this app's user-data folder only. It is never bundled, logged or committed.</small></p>
</section>

<section style="border:1px solid #333;border-radius:8px;padding:16px;margin:16px 0">
  <h2 style="margin-top:0">Save file</h2>
  <button id="choose">Choose save file</button>
  <button id="open" disabled>Open save</button>
  <p id="file"></p>
  <pre id="header" style="white-space:pre-wrap"></pre>
  <div id="members"></div>
</section>

<pre id="output" style="white-space:pre-wrap;overflow:auto;max-height:40vh"></pre>
</main>'''

updated, count = re.subn(r'<main.*?</main>', main, source, flags=re.S)
if count != 1:
    raise SystemExit(f'expected one main block, found {count}')

updated = updated.replace('<title>Aurora Universe Editor</title>', '<title>Aurora Save Browser</title>')
updated = updated.replace('assets/js/universe-editor.js', 'assets/js/save-browser.js')
open(base + r'\save-browser.html', 'w', encoding='utf-8', newline='\n').write(updated)
print('save-browser.html rebuilt from the canonical page shell')
