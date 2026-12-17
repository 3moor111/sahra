# Temporary: the live tv-login helper, without any account (start, wrong secret, signed-out approve, bad code, cancel).
set -e
U=https://erqqgeuiyqtvuynozrvn.supabase.co
K=$(grep -o "supabaseAnonKey: *'[^']*'" renderer/config.js | sed "s/.*'\(.*\)'/\1/")
fn() { curl -s -X POST "$U/functions/v1/tv-login" -H "apikey: $K" -H "Authorization: Bearer $K" -H 'content-type: application/json' -d "$1"; }
T=$(fn '{"action":"start","device":"Android TV"}'); echo "start: $(echo $T | jq -c '{code, expires_at, secret_len:(.secret|length), error}')"
ID=$(echo $T | jq -r .id); SEC=$(echo $T | jq -r .secret); CODE=$(echo $T | jq -r .code)
echo "poll: $(fn "{\"action\":\"poll\",\"id\":\"$ID\",\"secret\":\"$SEC\"}")"
echo "poll wrong secret: $(fn "{\"action\":\"poll\",\"id\":\"$ID\",\"secret\":\"nope\"}")"
echo "approve signed out: $(fn "{\"action\":\"approve\",\"code\":\"$CODE\"}")"
echo "poll after: $(fn "{\"action\":\"poll\",\"id\":\"$ID\",\"secret\":\"$SEC\"}")"
echo "cancel: $(fn "{\"action\":\"cancel\",\"id\":\"$ID\",\"secret\":\"$SEC\"}")"
echo "poll after cancel: $(fn "{\"action\":\"poll\",\"id\":\"$ID\",\"secret\":\"$SEC\"}")"
echo "table read with the public key: $(curl -s "$U/rest/v1/tv_logins?select=id" -H "apikey: $K" -H "Authorization: Bearer $K")"
