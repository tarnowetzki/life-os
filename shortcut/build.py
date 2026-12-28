"""Builds the unsigned "Life OS steps" shortcut. It holds no key: the person pastes that in on the phone."""
import plistlib, sys, uuid
SLOT = "\ufffc"
uid = lambda: str(uuid.uuid4()).upper()
state = lambda kind, value: {"WFSerializationType": kind, "Value": value}
acts = []
def add(name, **p):
    a = {"WFWorkflowActionIdentifier": "is.workflow.actions." + name, "WFWorkflowActionParameters": p}
    acts.append(a)
    return a
def ref(a, name):
    return {"Type": "ActionOutput", "OutputUUID": a["WFWorkflowActionParameters"]["UUID"], "OutputName": name}
def attach(r): return state("WFTextTokenAttachment", r)
def tokens(*parts):
    s, at = "", {}
    for p in parts:
        if isinstance(p, dict):
            at["{%d, 1}" % len(s)] = p
            s += SLOT
        else:
            s += p
    v = {"string": s}
    if at: v["attachmentsByRange"] = at
    return state("WFTextTokenString", v)
def text(*parts): return ref(add("gettext", UUID=uid(), WFTextActionText=tokens(*parts)), "Text")
def comment(t): add("comment", WFCommentActionText=t)
class When:
    """An If block. 100 is "has any value", 101 is "does not have any value"."""
    def __init__(self, r, cond): self.r, self.c, self.g = r, cond, uid()
    def __enter__(self): add("conditional", GroupingIdentifier=self.g, WFControlFlowMode=0, WFCondition=self.c, WFInput={"Type": "Variable", "Variable": attach(self.r)})
    def __exit__(self, *_): add("conditional", GroupingIdentifier=self.g, WFControlFlowMode=2, UUID=uid())

class Unless:
    """If the text contains a word do nothing, otherwise what is inside."""
    def __init__(self, r, word): self.r, self.w, self.g = r, word, uid()
    def __enter__(self):
        add("conditional", GroupingIdentifier=self.g, WFControlFlowMode=0, WFCondition=99, WFConditionalActionString=self.w, WFInput={"Type": "Variable", "Variable": attach(self.r)})
        add("conditional", GroupingIdentifier=self.g, WFControlFlowMode=1)
    def __exit__(self, *_): add("conditional", GroupingIdentifier=self.g, WFControlFlowMode=2, UUID=uid())

comment("Sends your steps to Life OS through your own Google Drive.\n\nBox 1 is for the key and box 2 for the address. Leave them empty and press play to scan the codes in Life OS.\n\nNever share this shortcut once the key is in it.")
comment("Box 1: the key")
key = text("")
comment("Box 2: the address")
address = text("")
# An empty Text still counts as a value, so look for a word that the right text always has.
for box, name, n, word in ((key, "key", "1", "refresh_token"), (address, "address", "2", "uploadType")):
    with Unless(box, word):
        code = ref(add("scanbarcode", UUID=uid()), "QR/Barcode")
        # A scanned code also carries its picture, so take only the text.
        words = text(code)
        with Unless(words, word):
            add("alert", WFAlertActionTitle="Not the right code", WFAlertActionMessage=tokens(f"Show the {name} in Life OS and press play again."), WFAlertActionCancelButtonShown=False)
            add("exit")
        add("setclipboard", UUID=uid(), WFInput=attach(words))
        add("alert", WFAlertActionTitle="Copied", WFAlertActionMessage=f"Now paste it into box {n} of this shortcut, which is for the {name}. Then press play again.", WFAlertActionCancelButtonShown=False)
        add("exit")

lists = []
for word, label in (("steps", "Steps"), ("kcal", "Active Calories")):
    rows = [
        {"Property": "Type", "Operator": 4, "Bounded": True, "Removable": False, "Values": {"Enumeration": state("WFStringSubstitutableState", label)}},
        {"Property": "Start Date", "Operator": 1001, "Bounded": True, "Removable": False, "Values": {"Number": "8", "Unit": 16}},
    ]
    extra = {"WFHKSampleFilteringUnit": "kcal"} if word == "kcal" else {}
    found = ref(add("filter.health.quantity", UUID=uid(), WFContentItemLimitEnabled=False, WFHKSampleFilteringGroupBy="Day", WFHKSampleFilteringFillMissing=False,
        WFContentItemFilter=state("WFContentPredicateTableTemplate", {"WFActionParameterFilterPrefix": 1, "WFContentPredicateBoundedDate": False, "WFActionParameterFilterTemplates": rows}), **extra), "Health Samples")
    group, item = uid(), attach({"Type": "Variable", "VariableName": "Repeat Item"})
    add("repeat.each", GroupingIdentifier=group, WFControlFlowMode=0, WFInput=attach(found))
    detail = lambda what: ref(add("properties.health.quantity", UUID=uid(), WFContentItemPropertyName=what, WFInput=item), what)
    day = ref(add("format.date", UUID=uid(), WFDate=tokens(detail("Start Date")), WFDateFormatStyle="Custom", WFDateFormat="yyyy-MM-dd"), "Formatted Date")
    text(word + " ", day, " ", detail("Value"))
    end = add("repeat.each", GroupingIdentifier=group, WFControlFlowMode=2, UUID=uid())
    lists.append(ref(add("text.combine", UUID=uid(), WFTextSeparator="New Lines", text=attach(ref(end, "Repeat Results"))), "Combined Text"))
body = text(lists[0], "\n", lists[1])

def send(url, method, file, headers):
    items = [{"WFItemType": 0, "WFKey": tokens(k), "WFValue": tokens(*v)} for k, v in headers]
    return ref(add("downloadurl", UUID=uid(), WFURL=url, WFHTTPMethod=method, ShowHeaders=True, WFHTTPHeaders=state("WFDictionaryFieldValue", {"WFDictionaryFieldValueItems": items}),
        WFHTTPBodyType="File", WFFormValues=state("WFDictionaryFieldValue", {"WFDictionaryFieldValueItems": []}), WFRequestVariable=attach(file)), "Contents of URL")
answer = send("https://oauth2.googleapis.com/token", "POST", key, [("Content-Type", ["application/json"])])
pas = ref(add("getvalueforkey", UUID=uid(), WFDictionaryKey="access_token", WFInput=attach(answer)), "Dictionary Value")
with When(pas, 101):
    add("notification", WFNotificationActionTitle="Life OS steps", WFNotificationActionBody="Google did not accept the key. Set up iPhone steps again in Life OS.")
    add("exit")
send(tokens(address), "PATCH", body, [("Authorization", ["Bearer ", pas]), ("Content-Type", ["text/plain"])])

out = {"WFWorkflowMinimumClientVersion": 900, "WFWorkflowMinimumClientVersionString": "900", "WFWorkflowClientVersion": "3100.0.4.2",
    "WFWorkflowIcon": {"WFWorkflowIconStartColor": 431817727, "WFWorkflowIconGlyphNumber": 59843}, "WFWorkflowImportQuestions": [], "WFWorkflowTypes": [],
    "WFWorkflowInputContentItemClasses": [], "WFWorkflowOutputContentItemClasses": [], "WFWorkflowHasOutputFallback": False, "WFWorkflowHasShortcutInputVariables": False, "WFWorkflowActions": acts}
with open(sys.argv[1], "wb") as f: plistlib.dump(out, f)
print(len(acts), "blocks")
