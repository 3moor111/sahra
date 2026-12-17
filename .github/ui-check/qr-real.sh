# Temporary (Omar said yes): the full TV sign-in against Sahra's live server with a temporary test account,
# which is deleted right after. Prints the account id so it can be removed.
set -e
U=https://erqqgeuiyqtvuynozrvn.supabase.co
K=$(grep -o "supabaseAnonKey: *'[^']*'" renderer/config.js | sed "s/.*'\(.*\)'/\1/")
DOMAIN=$(grep -o "USER_EMAIL_DOMAIN *= *'[^']*'" renderer/*.js | head -1 | sed "s/.*'\(.*\)'/\1/")
NAME=qrtest$(shuf -i 10000-99999 -n 1); PASS=$(openssl rand -hex 12)
fn() { curl -s -X POST "$U/functions/v1/tv-login" -H "apikey: $K" -H "Authorization: Bearer ${2:-$K}" -H 'content-type: application/json' -d "$1"; }
S=$(curl -s -X POST "$U/auth/v1/signup" -H "apikey: $K" -H 'content-type: application/json' -d "{\"email\":\"$NAME@$DOMAIN\",\"password\":\"$PASS\",\"data\":{\"username\":\"$NAME\",\"display_name\":\"QR test\"}}")
JWT=$(echo "$S" | jq -r .access_token); UID1=$(echo "$S" | jq -r '.user.id // .id'); echo "TESTUSER $UID1 name=$NAME session=$([ "$JWT" != null ] && echo yes || echo "no: $(echo $S | jq -c .)")"
T=$(fn '{"action":"start","device":"Android TV"}'); echo "start: $(echo $T | jq -c '{code, secret_len:(.secret|length), error}')"
ID=$(echo $T | jq -r .id); SEC=$(echo $T | jq -r .secret); CODE=$(echo $T | jq -r .code)
echo "poll before: $(fn "{\"action\":\"poll\",\"id\":\"$ID\",\"secret\":\"$SEC\"}")"
echo "approve bad code: $(fn '{"action":"approve","code":"ZZZZ2222"}' $JWT)"
echo "approve: $(fn "{\"action\":\"approve\",\"code\":\"${CODE:0:4}-${CODE:4}\"}" $JWT)"
echo "approve twice: $(fn "{\"action\":\"approve\",\"code\":\"$CODE\"}" $JWT)"
P=$(fn "{\"action\":\"poll\",\"id\":\"$ID\",\"secret\":\"$SEC\"}"); TH=$(echo $P | jq -r .token_hash); echo "poll after: token=$([ "$TH" != null ] && echo yes || echo "no $P")"
echo "poll again (used up): $(fn "{\"action\":\"poll\",\"id\":\"$ID\",\"secret\":\"$SEC\"}")"
V=$(curl -s -X POST "$U/auth/v1/verify" -H "apikey: $K" -H 'content-type: application/json' -d "{\"type\":\"email\",\"token_hash\":\"$TH\"}")
echo "verify type=email: user=$(echo $V | jq -r '.user.id // empty') same=$([ "$(echo $V | jq -r .user.id)" = "$UID1" ] && echo yes || echo no) own_session=$([ "$(echo $V | jq -r .access_token)" != null ] && [ "$(echo $V | jq -r .access_token)" != "$JWT" ] && echo yes || echo no) err=$(echo $V | jq -c '.msg // .error_description // empty')"
if [ "$(echo $V | jq -r .user.id)" != "$UID1" ]; then
  T=$(fn '{"action":"start","device":"TV"}'); ID=$(echo $T | jq -r .id); SEC=$(echo $T | jq -r .secret)
  fn "{\"action\":\"approve\",\"code\":\"$(echo $T | jq -r .code)\"}" $JWT > /dev/null
  TH=$(fn "{\"action\":\"poll\",\"id\":\"$ID\",\"secret\":\"$SEC\"}" | jq -r .token_hash)
  V=$(curl -s -X POST "$U/auth/v1/verify" -H "apikey: $K" -H 'content-type: application/json' -d "{\"type\":\"magiclink\",\"token_hash\":\"$TH\"}")
  echo "verify type=magiclink: same=$([ "$(echo $V | jq -r .user.id)" = "$UID1" ] && echo yes || echo no) err=$(echo $V | jq -c '.msg // .error_description // empty')"
fi
echo "token reused: $(curl -s -X POST "$U/auth/v1/verify" -H "apikey: $K" -H 'content-type: application/json' -d "{\"type\":\"email\",\"token_hash\":\"$TH\"}" | jq -c '{err:(.msg // .error_description), code:.error_code}')"
echo "TESTUSER $UID1"
