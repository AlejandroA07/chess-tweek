package com.chesstweek.shared.database;

import java.sql.Connection;
import java.sql.SQLException;

import javax.sql.DataSource;

import org.springframework.dao.CannotAcquireLockException;
import org.springframework.jdbc.support.JdbcTransactionManager;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.transaction.TransactionDefinition;

/**
 * Starts every transaction that is not read-only as SQLite's single writer.
 *
 * <p>SQLite's plain {@code BEGIN} takes that place at the first write. When the transaction has
 * read something by then and another one has written since, SQLite refuses the write at once
 * ({@code SQLITE_BUSY_SNAPSHOT}), however long a write may wait. {@code BEGIN IMMEDIATE} waits for
 * the place before the first read instead. Read-only transactions never wait for a writer.
 */
class WriteFirstTransactionManager extends JdbcTransactionManager {

    private static final long serialVersionUID = 1L;

    WriteFirstTransactionManager(DataSource dataSource) {
        super(dataSource);
    }

    @Override
    protected void doBegin(Object transaction, TransactionDefinition definition) {
        try {
            super.doBegin(transaction, definition);
        } catch (CannotCreateTransactionException exception) {
            // Reported like any other write that waited too long, which the endpoints answer.
            if (exception.getCause() instanceof SQLException cause) {
                throw new CannotAcquireLockException("The database is busy", cause);
            }
            throw exception;
        }
    }

    @Override
    protected void prepareTransactionalConnection(Connection connection, TransactionDefinition definition)
            throws SQLException {
        super.prepareTransactionalConnection(connection, definition);
        if (definition.isReadOnly()) {
            return;
        }
        try (var statement = connection.createStatement()) {
            // Ends the empty transaction the driver has just begun.
            statement.execute("COMMIT");
            try {
                statement.execute("BEGIN IMMEDIATE");
            } catch (SQLException exception) {
                // The pool ends the driver's transaction when it takes the connection back.
                statement.execute("BEGIN");
                throw exception;
            }
        }
    }
}
