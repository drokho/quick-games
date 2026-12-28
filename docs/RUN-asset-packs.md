# How to get the official RUN asset packs

Give this file to your AI coding agent and tell it which pack you want.

## The short version

The official RUN asset packs are **not** in the rundot CLI or the SDK. Do not look for a CLI command and do not scrape the website. They are in a public GitHub repo that uses Git LFS:

https://github.com/series-ai/jam-ready-assets

Packs made by the RUN team are the top-level folders that start with `run-`, for example `run-kit-kids-heist-crew`, `run-chonky-hounds`, `run-cubix-core`, `run-bean-squad`.

## Steps

### 1. Check git and Git LFS are installed

```
git lfs version
```

If Git LFS is missing, install it from https://git-lfs.com, then run:

```
git lfs install
```

Models and images are stored in LFS. Without it you only get tiny text files instead of the real assets.

### 2. Clone only the file list, not the whole repo

The full repo is several GB. This grabs just the structure:

```
git clone --filter=blob:none --sparse https://github.com/series-ai/jam-ready-assets.git
cd jam-ready-assets
```

### 3. See which packs exist

```
git ls-tree --name-only HEAD
```

### 4. Download just the pack you want

Replace the folder name with the pack you picked:

```
git sparse-checkout set run-kit-kids-heist-crew
```

### 5. Check the files are real

If any `.glb`, `.png` or `.webp` file is tiny and opens as text starting with `version https://git-lfs`, the real file was not fetched. Fix it with:

```
git lfs pull -I "run-kit-kids-heist-crew/**"
```

### 6. Read the pack's own notes

- The pack's `Readme.md` and `License.txt` (inside the pack, for example `run-kit-kids-heist-crew/3D/characters/`).
- `README.md` and `AGENTS.md` at the repo root. They explain the folder layout and the licence rules.

### 7. Copy the files into the game

Copy the files the game needs into the game's `public/assets` folder, and copy the pack's `License.txt` along with them. The licence file must ship inside the game.

## Notes

- **Models not loading in three.js:** many packs use compressed models (meshopt) and include a small three.js helper script. Set the meshopt decoder on the loader:
  `loader.setMeshoptDecoder(MeshoptDecoder)`
- **Licences:** "Core" packs are CC0. Themed RUN packs use the RUN licence: fine for games published on RUN, and `License.txt` must stay in the game files.
- **More packs later:** run `git sparse-checkout add <folder-name>`.
- **RUN Experiment:** use one RUN pack per game.
- **Whole repo instead:** `git lfs install` then a normal `git clone` of the repo works too, but it is a multi-GB download.
