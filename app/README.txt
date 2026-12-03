FOODRSU Demo

Run on Windows PowerShell:
  cd app
  $env:PORT=3001
  npm start

Open:
  http://localhost:3001

The Node server serves the website, API, and database connection. The app
connects to TiDB Cloud using the MySQL protocol. Copy .env.example to .env,
then fill TIDB_HOST, TIDB_USER, and TIDB_PASSWORD from the TiDB Cloud
connection dialog. Keep TIDB_PORT at 4000, use the isrgrootx1.pem CA file,
and set TIDB_DATABASE to foodrsu. Never commit .env.
To initialize or update the database, sign in as the admin and POST to
/api/init.
The demo merchant account manages ร้านเจ๊หน่อย and พีชชาบู; select a shop
in the merchant menu section to add or edit that shop's menu.

Demo accounts (password: 123456):
  Customer  customer@rsu.ac.th
  Merchant  merchant@rsu.ac.th
  Rider     rider@rsu.ac.th
  Admin     admin@rsu.ac.th

The users.password_hash column stores one-way scrypt hashes, not plaintext
passwords. The login API verifies the submitted password against this hash.

Deploy publicly on Render:
  1. In the Render Dashboard, create a Blueprint from this GitHub repository.
     Render reads render.yaml from the repository root.
  2. Enter TIDB_HOST, TIDB_USER, and TIDB_PASSWORD from the TiDB Cloud
     connection settings when prompted. Keep these values in Render's
     environment settings; never commit them or share them in chat.
  3. In TiDB Cloud, allow the outbound IP ranges shown under the Render
     service's Connect > Outbound settings. Do not allow all public IPs.
  4. After the deploy succeeds, open the public URL shown in Render.

The Render service uses the Singapore region and Free plan. Free services can
spin down when idle. This demo uses the existing TiDB Cloud database; anyone
with the public URL can use the demo accounts listed above.
