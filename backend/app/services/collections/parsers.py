import sqlite3


def read_bms_hashes(path: str) -> list[str]:
    con = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    
    rows = con.execute("SELECT md5 FROM song").fetchall()
    md5s = [row[0] for row in rows if row[0]]

    return md5s