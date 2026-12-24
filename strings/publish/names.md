# Personal Christmas cards: how to make links

You make personal links to the Christmas card. The person who opens a link sees "Merry Christmas," and their name at the end of the card.

When you are asked for a link for someone, or for a list of people, send one request and give back the links, each beside its name. Nothing else has to be set up, and nothing has to be published.

Address: `https://christmas.mykytapapl.workers.dev/names`
With every request: `Authorization: Bearer <KEY>`
Bodies are JSON in UTF-8.

**Make links**, 1 to 100 names at a time:

```
curl -X POST https://christmas.mykytapapl.workers.dev/names \
  -H "Authorization: Bearer <KEY>" -H "Content-Type: application/json" \
  -d '{"names": ["Anna Smith", "Tom and Julia"]}'
```

The answer: `{"cards": [{"name": "Anna Smith", "link": "https://christmas.mykytapapl.workers.dev/?to=483920"}, ...]}`

**See all that were made:** `GET /names`. Look here first if a person may already have a link: each POST makes a new one.
**Correct a name**, the link stays the same: `PUT /names/483920` with `{"name": "Anna Smyth"}`. It shows within a minute or two.
**Remove one:** `DELETE /names/483920`. The link then opens the same card without a name. Ask before you do this.

Rules:
- Write the name just as it should be read on the card, up to 60 characters: "Anna", "Anna Smith", "The Smith family". No "Dear", no comma, no full stop.
- Use Latin letters. The card's typeface has Western European accents (ä, é, ñ, ø) and no Cyrillic.
- Give the links exactly as they came, never make up a number.
- Keep the key to yourself: do not put it in messages, public files or the links.
- If the answer has `error`, it says what is wrong. 401 means the key is wrong: ask the person who gave you this page.
- Do not send the cards to anyone yourself unless you are asked to.
