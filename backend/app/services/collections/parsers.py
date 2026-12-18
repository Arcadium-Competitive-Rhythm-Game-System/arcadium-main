import sqlite3

from app.core.errors import UnsupportedCollection


# Reads the bms hashes (md5s) from an uploaded song database file
def read_bms_hashes(path: str) -> set[str]:
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)

    try:
        cols = {row[1] for row in con.execute("PRAGMA table_info(song)")}

        if "md5" in cols:
            rows = con.execute("SELECT md5 FROM song").fetchall()
        elif "hash" in cols:
            rows = con.execute("SELECT hash FROM song").fetchall()
        else:
            raise UnsupportedCollection()

        return {row[0].lower() for row in rows if row[0] and len(row[0]) == 32}
    except sqlite3.DatabaseError:
        raise UnsupportedCollection()
    finally:
        con.close()