package com.chesstweek.games.application;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import org.springframework.stereotype.Service;

import com.chesstweek.games.api.CatalogGame;
import com.chesstweek.games.api.GameRef;
import com.chesstweek.games.api.ImportedGameArchive;

/**
 * Turns imported games into stored games. A stored game has an owner's side; an import has none, so
 * White stands there and the game view names both players instead. The date is the import's: a PGN
 * may give none, or one long before the catalog's first year.
 */
@Service
class ImportedGameArchiveService implements ImportedGameArchive {

    private final GameCatalogStore store;
    private final LocalGameIds ids = new LocalGameIds();

    ImportedGameArchiveService(GameCatalogStore store) {
        this.store = store;
    }

    @Override
    public List<GameRef> store(String accountId, List<ImportedGame> games, Instant importedAt) {
        var stored = new ArrayList<CatalogGame>(games.size());
        for (ImportedGame game : games) {
            stored.add(new CatalogGame(
                    new GameRef(GameRef.Source.IMPORT, ids.next()),
                    importedAt,
                    importedAt,
                    CatalogGame.Status.UNKNOWN_FINISH,
                    game.whiteResult(),
                    CatalogGame.Color.WHITE,
                    null,
                    null,
                    new CatalogGame.Opponent(
                            CatalogGame.OpponentKind.ANONYMOUS, null, game.black(), game.blackRating(), null, null),
                    CatalogGame.Speed.CLASSICAL,
                    false,
                    CatalogGame.Variant.STANDARD,
                    null,
                    null,
                    null,
                    String.join(" ", game.movesSan()),
                    null,
                    List.of(),
                    true));
        }
        store.save(accountId, stored, importedAt);
        return stored.stream().map(CatalogGame::ref).toList();
    }
}
