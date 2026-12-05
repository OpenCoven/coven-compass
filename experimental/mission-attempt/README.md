# Experimental retained-attempt reader

This local tool reads the outcome of one selected attempt from a compatible owner-local Coven producer. It shows when Coven’s mission report matches the verified execution receipt. This comparison establishes the report’s provenance. Evaluator decisions and mission acceptance are recorded separately. Earlier producers can still show a verified receipt. The Compass static site is built from `dist/`.

Start the reader with Python 3.10 or newer.

```sh
python3 scripts/serve-mission-attempt.py --socket /absolute/path/to/owner/coven.sock
```

The command prints a private loopback URL. Append `&principalId=…&missionId=…&attemptId=…` using the URL-encoded identifiers of the reviewed attempt. The browser removes the access grant from the address bar and keeps it in memory for the current page. Reopen the private URL to reload the reader. Treat the printed URL as private. A new reader process issues a new grant. Stop the process to revoke the grant and disable reads.

The experimental [producer](https://github.com/OpenCoven/coven/pull/1889) supplies the verified or unresolved verdict after checking the owner and retained identifiers. [Producer and host qualification](https://github.com/OpenCoven/coven/issues/1886) tracks supported revisions and production activation. The reader serves only its own files and the inspection response on the printed origin.
