CREATE TABLE IF NOT EXISTS gate (
  id TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE,
  passhash TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  role TEXT NOT NULL,
  active INTEGER NOT NULL,
  created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY NOT NULL,
  uid TEXT NOT NULL REFERENCES users(id),
  expires TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS config (
  id TEXT PRIMARY KEY NOT NULL,
  data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL,
  description TEXT NOT NULL,
  image TEXT NOT NULL,
  recipe TEXT NOT NULL,
  active INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ingredients (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  minqty INTEGER NOT NULL,
  unitcost INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS stocklog (
  id TEXT PRIMARY KEY NOT NULL,
  ingredient TEXT NOT NULL REFERENCES ingredients(id),
  delta INTEGER NOT NULL,
  cost INTEGER NOT NULL,
  reason TEXT NOT NULL,
  supplier TEXT NOT NULL,
  actor TEXT NOT NULL,
  created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tableshop (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  area TEXT NOT NULL,
  state TEXT NOT NULL,
  visit TEXT NOT NULL,
  version INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY NOT NULL,
  tableid TEXT NOT NULL REFERENCES tableshop(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  guests INTEGER NOT NULL,
  startat TEXT NOT NULL,
  endat TEXT NOT NULL,
  expiry TEXT NOT NULL,
  state TEXT NOT NULL,
  deposit INTEGER NOT NULL,
  created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY NOT NULL,
  uid TEXT NOT NULL,
  tableid TEXT NOT NULL,
  visit TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  lines TEXT NOT NULL,
  subtotal INTEGER NOT NULL,
  fee INTEGER NOT NULL,
  discount INTEGER NOT NULL,
  total INTEGER NOT NULL,
  cost INTEGER NOT NULL,
  method TEXT NOT NULL,
  state TEXT NOT NULL,
  voucher TEXT NOT NULL,
  created TEXT NOT NULL,
  completed TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY NOT NULL,
  purpose TEXT NOT NULL,
  target TEXT NOT NULL,
  amount INTEGER NOT NULL,
  method TEXT NOT NULL,
  state TEXT NOT NULL,
  bank TEXT NOT NULL,
  account TEXT NOT NULL,
  holder TEXT NOT NULL,
  providerid TEXT UNIQUE,
  created TEXT NOT NULL,
  paidat TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ledger (
  id TEXT PRIMARY KEY NOT NULL,
  uid TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rewards (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  points INTEGER NOT NULL,
  kind TEXT NOT NULL,
  value INTEGER NOT NULL,
  active INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS vouchers (
  id TEXT PRIMARY KEY NOT NULL,
  uid TEXT NOT NULL REFERENCES users(id),
  reward TEXT NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  value INTEGER NOT NULL,
  state TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  amount INTEGER NOT NULL,
  created TEXT NOT NULL,
  actor TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shifts (
  id TEXT PRIMARY KEY NOT NULL,
  uid TEXT NOT NULL REFERENCES users(id),
  startat TEXT NOT NULL,
  endat TEXT NOT NULL,
  opening INTEGER NOT NULL,
  counted INTEGER NOT NULL,
  expected INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS roster (
  id TEXT PRIMARY KEY NOT NULL,
  uid TEXT NOT NULL REFERENCES users(id),
  startat TEXT NOT NULL,
  endat TEXT NOT NULL,
  note TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY NOT NULL,
  uid TEXT NOT NULL REFERENCES users(id),
  message TEXT NOT NULL,
  created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit (
  id TEXT PRIMARY KEY NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY NOT NULL,
  fingerprint TEXT NOT NULL,
  result TEXT NOT NULL,
  created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS promos (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  value INTEGER NOT NULL,
  startat TEXT NOT NULL,
  endat TEXT NOT NULL,
  active INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bookings ON bookings (tableid,startat,endat);

CREATE INDEX IF NOT EXISTS idx_sessions ON sessions (uid);

CREATE INDEX IF NOT EXISTS idx_orders ON orders (created);

CREATE INDEX IF NOT EXISTS idx_payments ON payments (purpose,target);

CREATE INDEX IF NOT EXISTS idx_ledger ON ledger (uid);

CREATE INDEX IF NOT EXISTS idx_stocklog ON stocklog (ingredient);

CREATE TABLE IF NOT EXISTS saleslog (
  id TEXT PRIMARY KEY, orderid TEXT NOT NULL, gross INTEGER NOT NULL,
  discount INTEGER NOT NULL, fee INTEGER NOT NULL, net INTEGER NOT NULL, created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profiles (
 uid TEXT PRIMARY KEY REFERENCES users(id), birthday TEXT NOT NULL, grantedyear TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_failures (email TEXT PRIMARY KEY, failures INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS captchas (id TEXT PRIMARY KEY, digest TEXT NOT NULL, expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS password_resets (uid TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE, created TEXT NOT NULL, expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS member_original_phone (
  uid TEXT PRIMARY KEY,
  phone TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS member_bookings (
  bookingid TEXT PRIMARY KEY,
  uid TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS member_contact_changes (
  uid TEXT PRIMARY KEY,
  old_email TEXT NOT NULL,
  new_email TEXT NOT NULL,
  phone TEXT NOT NULL,
  old_digest TEXT NOT NULL,
  new_digest TEXT NOT NULL,
  created TEXT NOT NULL,
  expires TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS mail_templates (kind TEXT PRIMARY KEY, subject TEXT NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gmail_settings (
  id TEXT PRIMARY KEY, sender TEXT NOT NULL, displayname TEXT NOT NULL, secret TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_otp_attempts (kind TEXT NOT NULL, uid TEXT NOT NULL, failures INTEGER NOT NULL, PRIMARY KEY (kind, uid));

CREATE TABLE IF NOT EXISTS rate_limits (
  id TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  expires TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_expiry ON rate_limits (expires);

CREATE TABLE IF NOT EXISTS account_deletions (
  uid TEXT PRIMARY KEY REFERENCES users(id),
  state TEXT NOT NULL CHECK (state IN ('PENDING','DELETED')),
  requested TEXT NOT NULL,
  deadline TEXT NOT NULL,
  previous_active INTEGER NOT NULL,
  requested_by TEXT NOT NULL,
  retry_at TEXT NOT NULL,
  deleted_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS account_deletions_due ON account_deletions(state, deadline, retry_at);
CREATE TABLE IF NOT EXISTS account_delete_codes (
  uid TEXT PRIMARY KEY REFERENCES users(id),
  email TEXT NOT NULL,
  digest TEXT NOT NULL,
  created TEXT NOT NULL,
  expires TEXT NOT NULL
);
