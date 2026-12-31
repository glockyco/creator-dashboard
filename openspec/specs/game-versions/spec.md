# Game Versions Specification

## Purpose

Tell you in Discord when a followed game gets a new version, so that guides and tools can be updated for it.

## Requirements

### Requirement: Hourly version check

The application SHALL check the public Steam version of every followed game hourly and keep each version it sees, with the time it was published and the time it was seen. One collector SHALL ask for every game and store each good answer, so that a problem with one game does not hide a new version of another.

#### Scenario: First version of a game

- **WHEN** a game is checked for the first time, or the followed app of a game changes
- **THEN** its version is stored without a Discord message or an Activity event

#### Scenario: Game returns to an earlier version

- **WHEN** the public version goes back to a build that was seen before
- **THEN** it is stored and announced as a change, and the message says that the game went back to an older version

#### Scenario: One game fails

- **WHEN** the answer for one game is unusable and the answers for the others are good
- **THEN** the versions of the others are stored and announced, and the collection counts as failed

### Requirement: Steam is the source

The application SHALL read Steam versions from Steam itself with an anonymous logon, not from a third party's copy, which can be outdated without a sign. It SHALL try another Steam server when one is unreachable, refuses the logon or closes the connection.

#### Scenario: Steam refuses or drops the connection

- **WHEN** no tried server answers the request
- **THEN** no version is stored, the collection counts as a transient failure and is retried automatically

### Requirement: Web version of Idle Raiders

The application SHALL also check the version file of the web version of Idle Raiders hourly, with its own collector. It SHALL store and announce it like a Steam version, under the name "Idle Raiders (web)" and with the version name from the file, because the web version can change days after Steam.

#### Scenario: New web version

- **WHEN** the version file names a build with another build time than the latest stored one
- **THEN** Discord receives one message for "Idle Raiders (web)"

### Requirement: Only trustworthy answers count

An answer without a public version or with an unexpected shape SHALL count as a permanent collection failure. All failing games SHALL share one incident that names them. An answer that is older than the latest stored version SHALL change nothing.

#### Scenario: No public version

- **WHEN** the answer for a game has no public branch
- **THEN** the collector fails, its issue opens and Discord receives a failure notification that names the game

#### Scenario: Source outage

- **WHEN** no game can be checked and the source later answers again
- **THEN** Discord receives one failure notification and one recovery notification for all games together

#### Scenario: Outdated answer

- **WHEN** the source answers with an earlier state of the game after a newer version was stored
- **THEN** no version is stored and no message is sent

### Requirement: One message for each change

Each change of a public version SHALL send one Discord message with the game, the publication time, links to the patch notes and the game's Steam news, and the build number. A repeated job SHALL NOT send a second message. A message that failed or was interrupted SHALL be attempted again.

#### Scenario: Job delivered twice

- **WHEN** the queue delivers the same collection job twice, one after the other or at the same time
- **THEN** the change is stored once and Discord receives one message

#### Scenario: Discord unavailable

- **WHEN** Discord rejects the message
- **THEN** the collection still counts as successful and the message is sent on a later hourly run
