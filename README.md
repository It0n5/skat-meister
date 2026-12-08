# skat-meister

**Skat Meister** is Skat, the classic German three-player card game, against two computer opponents. One HTML file with the cards, tables and characters built in. Opponents use a built-in strategy, or a local [Ollama](https://ollama.com) model if you connect one.

![A hand in progress: Elsa is the declarer and has just taken a trick](docs/screenshot.jpg)

## What it plays

| Part of the game | Details |
|---|---|
| **Bidding** | The usual order (Mittelhand to Vorhand, then Hinterhand), with every valid bid value |
| **Games** | Suit games, Grand, Null, Null Hand, Null Ouvert, and hand games |
| **Announcements** | Schneider, Schwarz and Ouvert for suit and Grand hand games |
| **Scoring** | Matadors with or without, game value, Schneider and Schwarz, doubled losses, and overbidding |
| **Ramsch** | Played when everyone passes: the player with the most card points loses them |
| **Kontra and Re** | An optional house rule, off by default |

It also has twelve opponents to choose from, each with a different appetite for risk, four table themes, an in-game guide to the rules and to strategy, tips while you play, statistics, and achievements. Progress is saved in the browser and can be exported to a file.

![Bidding as Mittelhand](docs/bidding.jpg)

## Run it

Download `index.html` and open it in a browser. To host it, turn on GitHub Pages for this repository (Settings → Pages → deploy from the `main` branch).

The page loads three display fonts from Google Fonts and falls back to system fonts when offline; everything else is inside the file.

Every control works with the mouse, and with Tab and Enter.

## Opponents driven by a local model (optional)

Browsers do not let a page opened from a file talk to Ollama. `skat-proxy.py` solves that: it serves the game and passes its model requests on to Ollama.

1. Install Ollama and pull a model, for example `ollama pull llama3.1:8b`.
2. Put `skat-proxy.py` next to `index.html` and run `python3 skat-proxy.py`.
3. The game opens at `http://localhost:8888`. Open **AI Setup** in the menu and choose which opponents the model plays.

The proxy needs Python 3.7 or later and no packages. It listens on your own computer only, serves the game page and nothing else from the folder, and forwards only the two Ollama calls the game makes (listing models and chatting). Set the `OLLAMA_HOST` environment variable if Ollama is not at `http://localhost:11434`.

If the model cannot be reached, or names a card that is not legal, the built-in strategy plays instead.

## Tests

The rules are tested without a browser. The test loads the game code out of `index.html`, plays three thousand hands with the game's own engine and bots, and checks every deal, bid, legal move, trick and score against a second, independent statement of the rules:

```
npm test
```

It needs Node 18 or later and no packages. The second run (`--rare`) makes the bot in the human seat play hand games, Null variants and announcements, so those scoring paths are covered too.

## Limits

- The computer players do not use the extra information when you play Ouvert, so an open game is easier against them than against people.
- The built-in opponents rarely choose Grand and almost never Null; they mostly play suit games.
- Scoring follows the common rules. Ramsch and Kontra/Re are house rules and vary from table to table.

## License

[MIT](LICENSE)
