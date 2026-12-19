import json
import os
import glob
import hashlib

W = r'C:\nt100-codebasemain\animation\workflows\forge-v116-jsfb-decode-20261106'
SRC = r'D:\forge-files\tmp-full-v116-extract-fast'
OUT = os.path.join(W, 'outputs', 'slow-full')
RES = os.path.join(W, 'results')


def trunc_list():
    rows = []
    for line in open(os.path.join(W, 'truncated-files.txt'), encoding='utf-8').read().splitlines()[1:]:
        if line.strip():
            sz, mb, rel = line.split('\t', 2)
            rows.append((int(sz), rel))
    return rows


def tail_ok(path):
    """A finished report is a closed JSON document whose envelope header is present.

    Two layouts exist: the shard script writes the old reader report (tableCount
    and truncated BEFORE tables) and the retry script writes the streamed report
    (tableCount/truncated AFTER tables). Check the envelope header + clean close
    instead of looking for a field at the end.
    """
    size = os.path.getsize(path)
    if size < 1000:
        return False
    with open(path, 'rb') as fh:
        head = fh.read(2048).decode('utf-8', 'replace')
        fh.seek(max(0, size - 512))
        tail = fh.read().decode('utf-8', 'replace')
    if '"reader_output"' not in head:
        return False
    if '"schema":' not in head:
        return False
    return tail.rstrip().endswith('}')


def main():
    rows = trunc_list()
    done, bad, missing, running = [], [], [], []
    for sz, rel in rows:
        out = os.path.join(OUT, rel[:-5].replace('/', os.sep) + '.json')
        part = out + '.part'
        if os.path.exists(part):
            running.append((sz, rel, os.path.getsize(part)))
            continue
        if not os.path.exists(out):
            missing.append((sz, rel))
            continue
        if tail_ok(out):
            done.append((sz, rel, os.path.getsize(out)))
        else:
            bad.append((sz, rel, os.path.getsize(out)))

    print('cap-limited set: %d files' % len(rows))
    print('  complete : %d (%.1f MB source -> %.1f MB JSON)'
          % (len(done), sum(r[0] for r in done) / 1024 / 1024, sum(r[2] for r in done) / 1024 / 1024))
    print('  decoding : %d' % len(running))
    for sz, rel, osz in sorted(running, reverse=True):
        print('      %8.1f MB src  %8.1f MB written  %s' % (sz / 1024 / 1024, osz / 1024 / 1024, rel))
    print('  incomplete: %d' % len(bad))
    for sz, rel, osz in sorted(bad):
        print('      %8.1f MB src  %8.1f MB json  %s' % (sz / 1024 / 1024, osz / 1024 / 1024, rel))
    print('  not started: %d' % len(missing))
    for sz, rel in sorted(missing, reverse=True):
        print('      %8.1f MB  %s' % (sz / 1024 / 1024, rel))

    # shard reported errors that are not in the cap-limited completed set
    errs = []
    for f in sorted(glob.glob(os.path.join(RES, 'slow-full-shard-*.json'))):
        for x in json.load(open(f, encoding='utf-8')):
            if x.get('status') == 'error':
                errs.append({'file': os.path.basename(f), 'rel': x['rel'], 'error': x.get('error', '')[:200]})
    print('\nshard-recorded errors: %d' % len(errs))
    for e in errs:
        print('   ', e['rel'], '|', e['error'].replace('\n', ' ')[:80])

    total_all = 23295
    excluded = ['Hide/HideCtrlData.hidelink.jsfb']
    summary = {
        'generated': 'finalize_decode.py',
        'corpus_jsfb_total': total_all,
        'excluded': excluded,
        'fast_decoded': 22707,
        'slow_decoded': 587,
        'slow_complete_at_cap': 555,
        'cap_limited': len(rows),
        'cap_limited_complete_unlimited': len(done),
        'cap_limited_in_progress': len(running),
        'cap_limited_incomplete': len(bad),
        'cap_limited_missing': len(missing),
        'shard_errors_remaining': errs,
        'decoded_total': total_all - len(excluded) - len(missing) - len(bad) - len(running),
        'outputs': {
            'fast': 'outputs/part-01 ... part-10',
            'slow': 'outputs/slow',
            'slow_full': 'outputs/slow-full',
        },
    }
    with open(os.path.join(RES, 'final-summary.json'), 'w', encoding='utf-8') as fh:
        json.dump(summary, fh, indent=2)
    print('\nsummary -> results/final-summary.json')
    print('decoded_total (computed):', summary['decoded_total'])


if __name__ == '__main__':
    main()
