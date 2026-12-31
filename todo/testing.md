# Testing on real machines

Everything so far was checked with bots, tests and still pictures from a computer without a graphics card.

- [ ] **MacBook Pro M4, trackpad:** pick up bottle and glass and drink while sober; then the whole level
- [ ] **Frame rate** on High, and whether walking looks smooth on the 120 Hz screen
- [ ] **Safari:** never run. WebKit on Linux closed while decoding MP3 and once ran out of memory at 3 GB; that may not apply to real Safari, but check sound and memory first
- [ ] **A first-time player** without help: where do they get stuck, and how long do they need?
- [ ] Ten minutes of continuous play, and several restarts, watching memory
- [ ] Sound by ear, on speakers and headphones
- [ ] Game step time: 8.9 ms in the middle, 36 ms at worst 1% on a busy two-core machine
- [ ] Two known test failures: Olga doesn't get to blaming Tikhon after the kettle (`situations` 1), and the old gray-room walking bot doesn't finish in 60 s (`core`)
