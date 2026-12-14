-- Password reset tokens are stored as SHA-256 hashes, never in plaintext.
-- Existing rows are raw tokens, so renaming the column invalidates every outstanding link
-- (users simply request a new one). No data is lost and no financial record is touched.
ALTER TABLE "PasswordResetToken" RENAME COLUMN "token" TO "tokenHash";
ALTER INDEX "PasswordResetToken_token_key" RENAME TO "PasswordResetToken_tokenHash_key";
