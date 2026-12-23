#!/usr/bin/env bash
# End-to-end smoke test against a running production server on :3111
set -uo pipefail
BASE="http://localhost:3111"
py() { python3 -c "$1"; }

TOKEN=$(curl -s -X POST "$BASE/api/auth/demo" | py "import sys,json;print(json.load(sys.stdin)['data']['token'])")
AUTH="Authorization: Bearer $TOKEN"
echo "token acquired: ${TOKEN:0:20}..."

echo "== kpis =="
curl -s -H "$AUTH" "$BASE/api/dashboard/stats" | py "
import sys,json
d=json.load(sys.stdin)['data']
k=d['kpis']
print({x:k[x] for x in ['totalSkus','unitsOnHand','lowStock','outOfStock','stockValue','monthlyRevenue','unpaidCount','unpaidAmount','invoiceCount']})
print('series', [(p['label'],p['revenue']) for p in d['monthlySeries']])
"

echo "== products =="
curl -s -H "$AUTH" "$BASE/api/products?limit=3" | py "
import sys,json
d=json.load(sys.stdin)['data']
print('total',d['total'],'summary',d['summary'])
print('first',[ (p['sku'],p['stockQty'],p['reorderThreshold']) for p in d['items']])
"

PRODUCT=$(curl -s -H "$AUTH" "$BASE/api/products?limit=1&sort=name&dir=asc" | py "
import sys,json
p=json.load(sys.stdin)['data']['items'][0]
print(f\"{p['id']}|{p['sku']}|{p['stockQty']}|{p['sellingPrice']}\")
")
IFS='|' read -r PID PSKU PSTOCK PPRICE <<< "$PRODUCT"
echo "target product: $PSKU stock=$PSTOCK price=$PPRICE"

echo "== stock adjust (restock 10) =="
curl -s -X POST -H "$AUTH" -H 'content-type: application/json' \
  -d "{\"type\":\"restock\",\"quantity\":10,\"note\":\"smoke test delivery\"}" \
  "$BASE/api/products/$PID/adjust" | py "import sys,json;d=json.load(sys.stdin);print(d['data']['product'] if d.get('ok') else d)"

echo "== create invoice (sent) =="
INVOICE=$(curl -s -X POST -H "$AUTH" -H 'content-type: application/json' -d "{
  \"customerName\":\"Smoke Test Bistro\",\"customerEmail\":\"smoke@test.io\",
  \"taxRate\":8.5,\"status\":\"sent\",
  \"items\":[{\"productId\":\"$PID\",\"description\":\"smoke line\",\"quantity\":3,\"unitPrice\":$PPRICE}]
}" "$BASE/api/invoices")
echo "$INVOICE" | py "
import sys,json
d=json.load(sys.stdin)
i=d['data']['invoice'] if d.get('ok') else None
print('FAIL', d) if not i else print(i['number'], i['status'], 'total=',i['total'],'tax=',i['taxAmount'],'warnings=',d['data']['warnings'])
print(i['id'] if i else '')
" > /tmp/inv.txt
cat /tmp/inv.txt
INVID=$(tail -1 /tmp/inv.txt)

echo "== stock after issue =="
curl -s -H "$AUTH" "$BASE/api/products/$PID" | py "
import sys,json
d=json.load(sys.stdin)['data']
print('stockQty',d['product']['stockQty'],'movements',[(m['type'],m['quantityChange']) for m in d['movements'][:3]])
"

echo "== status -> paid =="
curl -s -X POST -H "$AUTH" -H 'content-type: application/json' -d '{"status":"paid"}' "$BASE/api/invoices/$INVID/status" | py "import sys,json;d=json.load(sys.stdin);print(d['data']['invoice']['status'], d['data']['invoice']['amountPaid'], d['data']['stockEffect']) if d.get('ok') else print(d)"

echo "== status -> cancelled (stock must return) =="
curl -s -X POST -H "$AUTH" -H 'content-type: application/json' -d '{"status":"cancelled"}' "$BASE/api/invoices/$INVID/status" | py "import sys,json;d=json.load(sys.stdin);print(d['data']['invoice']['status'], d['data']['stockEffect']) if d.get('ok') else print(d)"
curl -s -H "$AUTH" "$BASE/api/products/$PID" | py "import sys,json;print('stockQty restored to', json.load(sys.stdin)['data']['product']['stockQty'])"

echo "== illegal transition (cancelled -> paid) =="
curl -s -X POST -H "$AUTH" -H 'content-type: application/json' -d '{"status":"paid"}' "$BASE/api/invoices/$INVID/status" | head -c 200; echo

echo "== print html =="
curl -s -H "$AUTH" "$BASE/api/invoices/$INVID/print" | head -c 120; echo
echo "== pdf =="
curl -s -H "$AUTH" "$BASE/api/invoices/$INVID/pdf?download=1" -o /tmp/inv.pdf -w "http=%{http_code} type=%{content_type} bytes=%{size_download}\n"
head -c 8 /tmp/inv.pdf | xxd | head -1
echo "== exports =="
curl -s -H "$AUTH" "$BASE/api/export/products" -w " [http=%{http_code}]\n" | head -3
curl -s -H "$AUTH" "$BASE/api/export/invoices" -o /tmp/inv.csv -w "invoices csv http=%{http_code} bytes=%{size_download}\n"
head -2 /tmp/inv.csv
echo "== ledger =="
curl -s -H "$AUTH" "$BASE/api/stock-movements?limit=4" | py "import sys,json;print([(m['type'],m['quantityChange'],m['product']['sku']) for m in json.load(sys.stdin)['data']['items']])"
echo "== unauthorized =="
curl -s "$BASE/api/products" -w " [http=%{http_code}]\n" | head -c 120; echo
echo "== sku uniqueness guard =="
curl -s -X POST -H "$AUTH" -H 'content-type: application/json' -d "{\"sku\":\"$PSKU\",\"name\":\"Duplicate\",\"unitCost\":1,\"sellingPrice\":2,\"stockQty\":1,\"reorderThreshold\":1}" "$BASE/api/products" | head -c 220; echo
echo "== cookie fallback =="
curl -s -H "Cookie: iim_token=$TOKEN" "$BASE/api/auth/me" | head -c 90; echo
echo "== staff login =="
curl -s -X POST -H 'content-type: application/json' -d '{"email":"staff@stockyard.io","password":"demo1234"}' "$BASE/api/auth/login" | py "import sys,json;d=json.load(sys.stdin);print(d['data']['user']['role'], d['data']['workspace']['name']) if d.get('ok') else print(d)"
