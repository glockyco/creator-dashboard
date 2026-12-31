-- Every public Steam version seen for a followed game, with the state of its Discord message.
-- Versions are compared per app, so following another app of a game starts silently.
CREATE TABLE game_versions (
  id                        INTEGER PRIMARY KEY AUTOINCREMENT,
  app_id                    TEXT    NOT NULL,
  game                      TEXT    NOT NULL,
  build_id                  INTEGER NOT NULL,
  -- NULL for the first version seen of an app, which is not a change.
  previous_build_id         INTEGER,
  -- Steam raises this with every change to an app, so a lower number marks an outdated answer.
  change_number             INTEGER NOT NULL,
  published_at              INTEGER NOT NULL,
  seen_at                   INTEGER NOT NULL,
  notification_state        TEXT    NOT NULL
    CHECK (notification_state IN ('not_required', 'pending', 'sending', 'sent', 'failed')),
  notification_attempted_at INTEGER,
  notified_at               INTEGER
);
CREATE INDEX idx_gv_app ON game_versions(app_id, id DESC);
