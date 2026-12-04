# Privacy

QuantFox collects nothing and sends nothing anywhere. There is no server, no
analytics and no account.

What it does on your computer:

- **Reads what Firefox already knows** about the page in each tab: the key
  exchange, certificate chain and server address of the main page's
  connection (`webRequest.getSecurityInfo`). It never reads page content.
- **Looks up the site's addresses** (AAAA and A records) through Firefox's own
  resolver (`dns.resolve`), the same one Firefox uses to load the page.
- **Asks the site itself** when the page can't answer (an `http:` page, or a
  tab opened before QuantFox was installed): one `HEAD` request to the
  site's `https://` address, without cookies.
- **Remembers results in memory** (`storage.session`) so it doesn't repeat
  checks. They are cleared when Firefox quits.

Its manifest declares that it collects no data
(`data_collection_permissions: none`).
