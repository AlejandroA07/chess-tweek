package com.chesstweek.gamereview.internal.engine;

import java.io.IOException;
import java.nio.file.Path;

interface EngineProcessLauncher {

    EngineProcess launch(Path executable) throws IOException;

    /**
     * Starts the engine for unattended background work, at a lower scheduling priority where the
     * launcher supports it, so that everything else on the machine comes first.
     */
    default EngineProcess launchInBackground(Path executable) throws IOException {
        return launch(executable);
    }
}
