-- The build as the game itself names it, for versions that do not come from Steam. NULL shows build_id.
ALTER TABLE game_versions ADD COLUMN build_name TEXT;
