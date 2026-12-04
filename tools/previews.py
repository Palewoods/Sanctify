"""The short text shown for an entry before it is opened: its first sentences, always complete.
Used by slim_texts.py and lang_texts.py. excerptOf() in app/app.js follows the same rules.
"""
import re

PREVIEW = 220
# A sentence ends after a word of three letters or more, a year, or a closing mark; "St.", "c.", and "3." don't end one
END = re.compile(r'(?:([^\W\d_]{3,})|\d{3,}|[)”’"»])[.!?]+[”’"»)]*(?=\s+[“‘"«„(¿¡]?(\w)|\s*$)')
NOT_ENDS = {'Ven', 'Sts', 'Mrs', 'Sta', 'Sto', 'Msgr', 'vol', 'bzw', 'ggf'}

def sentence_ends(text):
    return [m.end() for m in END.finditer(text) if m.group(1) not in NOT_ENDS
            and (not m.group(2) or m.group(2).isupper() or m.group(2).isdigit())]

def preview(text):
    if len(text) <= PREVIEW: return text
    ends = sentence_ends(text) or [len(text)]
    return text[:max([e for e in ends if e <= PREVIEW] or ends[:1])]

if __name__ == '__main__':
    assert preview('He met St. Peter. ' + 'He went far and wide. ' * 20).startswith('He met St. Peter. He went far and wide.')
    assert preview('A ' + 'long ' * 60 + 'sentence, d. 1622. Next one.').endswith('1622.')
    assert preview('Er starb am 3. Dezember. X' + 'x' * 300).endswith('Dezember.')
    print('ok')
