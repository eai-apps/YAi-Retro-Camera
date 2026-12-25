"""Newest system together with a device that it really supports. usage: pick.py <iOS|watchOS> <regex of the device name> -> "<device type> <runtime>" """
import json, re, subprocess, sys
system, wish = sys.argv[1:3]
runtimes = json.loads(subprocess.check_output(['xcrun', 'simctl', 'list', 'runtimes', 'available', '-j']))['runtimes']
for r in sorted((r for r in runtimes if r['platform'] == system), key=lambda r: [int(n) for n in r['version'].split('.')], reverse=True):
    fit = [d for d in r.get('supportedDeviceTypes', []) if re.search(wish, d['name'])]
    # GitHub also has special systems for one single model; an ordinary one knows many.
    if fit and len(r['supportedDeviceTypes']) > 5: print(fit[-1]['identifier'], r['identifier'], r['version'].split('.')[0]); sys.exit()
sys.exit(f'no simulator for {system} {wish}')
