-- Isolated synthetic benchmark. No production records are changed.
BEGIN;
CREATE TEMP TABLE sample (LIKE decision INCLUDING DEFAULTS);
ALTER TABLE sample ALTER COLUMN seq DROP DEFAULT;
INSERT INTO sample(seq,dive,version,actor,key,command,snapshot,"at")
 SELECT i,'bench-'||((i-1)/8),1+(i-1)%8,'iris','k'||i,'{}','{}',now() FROM generate_series(1,10000) i;
ANALYZE sample;
EXPLAIN (ANALYZE,BUFFERS) SELECT actor,"at" FROM sample WHERE dive='bench-700' AND version<=6 ORDER BY version DESC LIMIT 1;
SAVEPOINT baseline;
EXPLAIN (ANALYZE,BUFFERS) INSERT INTO sample SELECT seq+10000,'more-'||dive,version,actor,key,command,snapshot,"at",receipt FROM sample;
ROLLBACK TO baseline;
CREATE INDEX measured ON sample(dive,version DESC) INCLUDE(actor,"at");
ANALYZE sample;
EXPLAIN (ANALYZE,BUFFERS) SELECT actor,"at" FROM sample WHERE dive='bench-700' AND version<=6 ORDER BY version DESC LIMIT 1;
EXPLAIN (ANALYZE,BUFFERS) INSERT INTO sample SELECT seq+10000,'more-'||dive,version,actor,key,command,snapshot,"at",receipt FROM sample;
ROLLBACK;
