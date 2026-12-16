# Optional GLB assets

Place chess pieces in `pieces/` using the lowercase names `king.glb`, `queen.glb`, `rook.glb`, `bishop.glb`, `knight.glb`, and `pawn.glb`. These six models are reused for both sides and tinted accordingly. For independent white/black materials, place overrides with the same filenames in `pieces/white/` and `pieces/black/`.

Place default player avatars in `players/white.glb` and `players/black.glb`. Missing files are allowed: ChessMasterAI uses its built-in procedural models for any asset that is not present. See the root README for details.
