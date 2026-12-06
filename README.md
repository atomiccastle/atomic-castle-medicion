# atomic-castle-medicion

Programs that measure a channel on Facebook, Instagram, TikTok and YouTube every 30 minutes with GitHub Actions and publish an encrypted dashboard.

The code is open. The data (`datos/`, `rivales/`, `ideas/`, `ultron/` and other files listed in `.gitattributes`) is stored encrypted with AES-256-GCM by `cifrado.js`, a git filter, and can't be read without the key.
