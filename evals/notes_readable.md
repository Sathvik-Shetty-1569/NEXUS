# Anteroom notes (161). Read these: an interviewer can ask about any of them.


## System Design

**sysdes-001**: CAP theorem: a distributed system can only guarantee two of Consistency, Availability, and Partition tolerance at once. Since network partitions are unavoidable in practice, real systems choose between CP (favor consistency, e.g. HBase, etcd) and AP (favor availability, e.g. Cassandra, DynamoDB) when a partition occurs.

**sysdes-002**: Load balancing strategies: round robin (simple, ignores server load), least connections (routes to the server with fewest active connections), and consistent hashing (minimizes re-mapping when nodes are added/removed, important for caches and sharded databases).

**sysdes-003**: Caching patterns: cache-aside (app checks cache, falls back to DB and populates cache on miss), write-through (writes go to cache and DB together, stronger consistency but slower writes), and write-behind (writes go to cache first and are flushed to DB asynchronously, faster but risks data loss).

**sysdes-004**: Database sharding splits a large table across multiple machines by a shard key (e.g. user_id). Range-based sharding is simple but can create hotspots; hash-based sharding distributes load evenly but makes range queries expensive. Resharding is the hard part -- consistent hashing helps.

**sysdes-005**: Message queues (Kafka, RabbitMQ, SQS) decouple producers from consumers and smooth out traffic spikes. Kafka is log-based and built for high-throughput streaming with replay; RabbitMQ is a traditional broker better suited to complex routing and per-message acknowledgment semantics.

**sysdes-006**: Designing a URL shortener: generate a short code (base62 encoding of an auto-incrementing ID, or a hash with collision checks), store the mapping in a key-value store for O(1) lookups, and use a read-through cache in front of the DB since reads vastly outnumber writes.


## Python DSA

**dsa-001**: Two-pointer technique works well on sorted arrays or linked lists: one pointer scans from the start, another from the end (or a slow/fast pair), letting you solve problems like pair sum, removing duplicates, or cycle detection in O(n) time and O(1) extra space.

**dsa-002**: Sliding window is the go-to pattern for 'longest/shortest substring or subarray satisfying X' problems. Expand the right edge to grow the window, shrink from the left when a constraint is violated, and track the best answer as you go -- this turns an O(n^2) brute force into O(n).

**dsa-003**: Dictionaries in Python (hash maps) give average O(1) insert/lookup/delete. They're the first tool to reach for when a problem involves counting frequencies, checking for 'have I seen this before', or needing a fast complement lookup (e.g. two-sum).

**dsa-004**: Binary search isn't just for sorted arrays -- it applies to any monotonic predicate. 'Find the minimum value of X such that condition(X) is true' is a strong signal to binary search over the answer space itself, not just the input array.

**dsa-005**: Recursion + memoization (top-down DP) is often easier to reason about than bottom-up tabulation: write the brute-force recursive solution first, identify overlapping subproblems, then add an `lru_cache` or explicit dict cache keyed on the function's arguments.

**dsa-006**: Graph traversal choice matters: BFS finds shortest paths in unweighted graphs and explores level-by-level (good for 'minimum steps' problems); DFS is better for exhaustive search, cycle detection, and topological sort, and uses less memory for deep graphs since it doesn't hold a full frontier.


## Behavioral

**behav-001**: The STAR method structures behavioral answers: Situation (brief context), Task (what you specifically needed to do), Action (what you actually did -- this should be the bulk of the answer), Result (the measurable outcome, and ideally what you'd do differently).

**behav-002**: For 'tell me about a conflict with a teammate' questions, interviewers are listening for whether you addressed the disagreement directly and professionally, focused on the problem rather than the person, and reached a resolution -- not for who was 'right'.

**behav-003**: 'Tell me about a time you failed' answers land best when you own the mistake plainly (no excuses or blame-shifting), explain the concrete root cause you identified, and describe what changed in how you work as a result.

**behav-004**: When asked 'why this company', avoid generic praise. Tie your answer to something specific -- a product decision, engineering blog post, or technical challenge the company has publicly discussed -- and connect it to what you personally want to work on next.

**behav-005**: For 'describe a time you had to learn something quickly', a strong answer names the specific resource or strategy you used (not just 'I read the docs'), the timeline you were under, and how you validated you'd actually learned it well enough to apply it.


## Machine Learning

**ml-001**: Bias-variance tradeoff: high-bias models (e.g. linear regression on nonlinear data) underfit and have high training error; high-variance models (e.g. deep trees) overfit, memorizing noise and generalizing poorly. Regularization, more data, and cross-validation are the standard levers to balance the two.

**ml-002**: Precision vs recall: precision is 'of the items I flagged positive, how many were actually positive' (cost of false positives), recall is 'of all actual positives, how many did I catch' (cost of false negatives). Which one to optimize for depends entirely on which error is more expensive for the use case -- e.g. spam filtering favors precision, cancer screening favors recall.

**ml-003**: Attention in transformers computes a weighted sum of value vectors, where weights come from the scaled dot product of query and key vectors passed through softmax. Multi-head attention runs several of these in parallel with different learned projections, letting the model attend to different types of relationships simultaneously.

**ml-004**: RAG (retrieval-augmented generation) grounds an LLM's answer in retrieved documents rather than relying purely on parametric memory. It reduces hallucination and lets you update knowledge without retraining, but retrieval quality (chunking strategy, embedding model, reranking) usually matters more to end results than the generator model choice.

**ml-005**: Cross-validation (typically k-fold) gives a more reliable estimate of a model's generalization performance than a single train/test split, since every data point gets used for both training and validation across folds. Always fit preprocessing steps (scaling, imputation) only on the training fold to avoid data leakage.


## SQL

**sql-001**: INNER JOIN returns only matching rows from both tables; LEFT JOIN returns all rows from the left table plus matches from the right (NULLs where there's no match). A common bug is using LEFT JOIN but then filtering on a right-table column in the WHERE clause, which silently turns it back into an INNER JOIN.

**sql-002**: Window functions (e.g. RANK() OVER (PARTITION BY ... ORDER BY ...)) let you compute per-row rankings, running totals, or comparisons to neighboring rows without collapsing the result set the way GROUP BY does -- essential for 'top N per group' queries.

**sql-003**: Indexes speed up reads (especially WHERE, JOIN, and ORDER BY on indexed columns) but slow down writes, since every insert/update must also update the index. A composite index's column order matters -- it can only be used efficiently as a left-to-right prefix of the query's filter columns.


## REST API Design

**api-001**: URL path versioning (/v1/users, /v2/users) is visible in logs, easy to route and cache, and simple for clients to try in a browser. Its downside is that every new version creates new URLs. Header versioning keeps URLs stable but is easier to forget, harder to test by hand, and needs a Vary header so caches treat versions separately.

**api-002**: An idempotent operation gives the same result when repeated. GET, PUT and DELETE should be idempotent; POST usually is not. For payments, the client sends a unique idempotency key and the server stores it with the result, so a retry after a timeout returns the saved result instead of charging twice.

**api-003**: Use HTTP status codes to say what happened: 200 OK, 201 Created, 204 No Content, 400 bad request from the client, 401 not authenticated, 403 authenticated but not allowed, 404 not found, 409 conflict, 429 too many requests, 500 server error. Returning 200 with an error message inside the body breaks clients and monitoring.

**api-004**: Pagination stops one request from returning millions of rows. Offset pagination (?page=3&limit=20) is simple but slow on large offsets and can skip or repeat rows when data changes. Cursor pagination returns a pointer to the last item seen (WHERE id > cursor) and stays fast and stable on large, changing data.

**api-005**: PUT replaces a whole resource, while PATCH changes only the fields sent. PUT is idempotent by definition. PATCH is idempotent only if the update is absolute (set status=paid), not relative (add 1 to balance).

**api-006**: A consistent error format helps clients: return the same JSON shape every time, such as a machine-readable code, a human message, and the field at fault for validation errors. Never leak stack traces or database errors to the client; log them on the server with a request ID instead.

**api-007**: GraphQL lets the client ask for exactly the fields it needs in one request, which avoids over-fetching and many round trips. Its costs are harder HTTP caching, the risk of very expensive nested queries (needs depth and cost limits), and the N+1 query problem on the server unless batching such as DataLoader is used.

**api-008**: Rate limiting protects an API from abuse and overload. A token bucket allows short bursts while enforcing an average rate; a fixed window counter is simpler but lets double the limit through at a window boundary. Return 429 with a Retry-After header, and limit per user or API key, not only per IP address.

**api-009**: Authentication proves who the caller is; authorization decides what that caller may do. Check authorization on the server for every request, including that the user owns the resource being requested. Skipping that ownership check is called broken object-level authorization, a very common API vulnerability.

**api-010**: Backward-compatible API changes do not break existing clients: adding a new optional field or a new endpoint is safe. Removing or renaming a field, changing a type, or making an optional parameter required is breaking and needs a new version or a deprecation period announced in advance.

**api-011**: HTTP caching uses headers: Cache-Control sets how long a response can be reused, and ETag lets a client send If-None-Match so the server can answer 304 Not Modified without a body. Only GET responses that do not depend on the user should be cached by shared caches.

**api-012**: Webhooks let a server call your URL when an event happens, instead of you polling. The receiver should verify a signature on each request, respond quickly with 2xx, process work in the background, and handle duplicate deliveries, because senders retry when they get no response.


## Concurrency

**con-001**: A race condition happens when the result depends on the timing of threads. Example: two threads read a counter as 5 and both write 6, losing one update. Fix it with a lock around the read-modify-write, an atomic operation, or by avoiding shared mutable state.

**con-002**: A deadlock happens when threads wait for each other forever. It needs four conditions: mutual exclusion, hold and wait, no preemption, and circular wait. The usual fix is to always acquire locks in one fixed global order, or to use a try-lock with a timeout, release, and retry.

**con-003**: A process has its own memory space; threads in one process share memory. Threads are cheaper to create and communicate quickly, but a bug in one can corrupt shared data, and a crash can take down the whole process. Separate processes are safer and can use multiple CPU cores in Python.

**con-004**: The Python GIL (global interpreter lock) lets only one thread run Python bytecode at a time in CPython. So threads do not speed up CPU-heavy work, but they still help with I/O-bound work because the lock is released while waiting. For CPU-bound work use multiprocessing or native extensions.

**con-005**: asyncio runs many coroutines on one thread using an event loop. A coroutine gives control back at each await, so while one task waits for the network, others run. Awaiting calls one by one takes the sum of their times; asyncio.gather runs them concurrently and takes about the slowest one.

**con-006**: One blocking call, such as time.sleep or a synchronous database query, inside an async function freezes the whole event loop and every other request. Use the async version (asyncio.sleep, an async driver) or run the blocking call in a thread pool with run_in_executor.

**con-007**: A mutex lets one thread at a time into a critical section. A semaphore allows up to N threads at once, for example to limit a service to 10 concurrent connections. A read-write lock lets many readers in together but gives writers exclusive access.

**con-008**: Concurrency means handling many tasks by interleaving them, possibly on one core. Parallelism means running tasks at the same instant on multiple cores. A single-threaded asyncio server is concurrent but not parallel.

**con-009**: A thread pool reuses a fixed number of worker threads instead of creating one per task. This limits memory use and creation cost. A pool that is too small starves tasks; a queue that is unbounded can grow until memory runs out, so set a size limit and decide what to do when it is full.

**con-010**: The producer-consumer pattern uses a thread-safe queue between code that creates work and code that processes it. A bounded queue gives backpressure: when it is full, producers wait, which stops a fast producer from overwhelming a slow consumer.

**con-011**: Optimistic concurrency control does not lock rows. It reads a version number, and the update succeeds only if the version is unchanged (UPDATE ... WHERE id=1 AND version=7). If another writer got there first, zero rows change and the code retries. It works well when conflicts are rare.

**con-012**: Thread-safe code protects shared data from concurrent access. Safest options: keep data local to each thread, use immutable data, use thread-safe structures such as queue.Queue, or protect shared state with a lock held for as short a time as possible.

**con-013**: Goroutines in Go are lightweight tasks managed by the Go runtime, costing a few kilobytes each, so programs can run thousands of them. Goroutines communicate through channels, following the idea of sharing memory by communicating rather than communicating by sharing memory.


## Testing

**test-001**: A unit test checks one small piece of code in isolation; an integration test checks that several parts work together, for example your code with a real database; an end-to-end test drives the whole system like a user. Aim for many fast unit tests, fewer integration tests, and few end-to-end tests (the test pyramid).

**test-002**: To test code that calls an external HTTP API, pass the HTTP client into the code (dependency injection) and replace it with a mock or fake in tests. The test then runs without the network, gives the same result every time, and can simulate timeouts and 500 errors that are hard to trigger for real.

**test-003**: A mock records how it was called and can be told what to return; a stub only returns canned answers; a fake is a simple working replacement, such as an in-memory database. Over-mocking makes tests pass while the real integration is broken, so keep at least some tests against real components.

**test-004**: A flaky test sometimes passes and sometimes fails with no code change. Common causes are timing and sleeps, shared state between tests, test order dependence, real network calls, and randomness or current time. Fix the cause (control time, isolate data) instead of re-running until green.

**test-005**: Good unit tests follow arrange-act-assert: set up the data, call the code, check the result. Each test checks one behaviour and has a name that says what is expected. Tests should not depend on each other or on execution order.

**test-006**: Code coverage shows which lines tests executed, not whether they check anything useful. A test with no assertions can give 100% coverage. Use coverage to find untested code, and judge quality by whether tests would fail if the code were broken.

**test-007**: Test-driven development (TDD) means writing a failing test first, writing just enough code to pass it, then refactoring. It pushes you to design code that is easy to test. It is less useful for exploratory work where the design is still unknown.

**test-008**: Property-based testing generates many random inputs and checks that a rule always holds, such as sorting twice gives the same result as sorting once. When it finds a failure it shrinks the input to a small example. It finds edge cases a developer did not think of.

**test-009**: In a CI/CD pipeline, continuous integration runs build and tests on every commit so broken code is caught early. Continuous delivery keeps the main branch always deployable; continuous deployment releases every passing change automatically. Fast pipelines matter because slow ones push people to skip them.

**test-010**: Testing a database layer: run tests against a real database of the same type as production (for example in a container), start each test with a clean state using transactions that roll back, and avoid SQLite as a stand-in for PostgreSQL because behaviour differs.

**test-011**: Regression tests are added after a bug is found: first write a test that reproduces the bug and fails, then fix the code until it passes. This keeps the same bug from returning.


## SQL

**sql-004**: A composite index on (order_date, user_id) helps queries that filter on order_date, or on order_date and user_id, but not queries that filter only on user_id. Put the column used for equality or the most selective range first according to the queries you run, and use covering indexes (including all selected columns) to avoid table lookups.

**sql-005**: GROUP BY collapses rows into groups so aggregate functions (SUM, COUNT, AVG) work per group. WHERE filters rows before grouping; HAVING filters groups after aggregation. Example: HAVING COUNT(*) > 5 keeps only groups with more than five rows.

**sql-006**: A primary key uniquely identifies each row and cannot be NULL. A foreign key points to a primary key in another table and stops you inserting orphan rows. A unique constraint prevents duplicates in other columns and, like a primary key, is backed by an index.

**sql-007**: Normalization splits data into tables so each fact is stored once, which avoids update anomalies. First normal form: no repeating groups. Second: no partial dependence on part of a composite key. Third: no dependence between non-key columns. Denormalizing on purpose can speed up reads at the cost of duplicate data.

**sql-008**: ACID properties of transactions: Atomicity (all or nothing), Consistency (rules and constraints always hold), Isolation (concurrent transactions do not see each other's half-finished work), Durability (committed data survives a crash). A bank transfer needs both the debit and credit in one transaction.

**sql-009**: Isolation levels trade safety for speed. Read committed prevents dirty reads. Repeatable read also stops a row from changing between two reads in one transaction. Serializable behaves as if transactions ran one at a time. Higher levels cause more blocking or retries.

**sql-010**: EXPLAIN (or EXPLAIN ANALYZE) shows how the database will run a query. A sequential scan on a large table usually means a missing index. Look at estimated vs actual rows, the join type, and whether the planned index is really used.

**sql-011**: The N+1 query problem: code loads 100 orders with one query, then runs one more query per order to fetch its customer, making 101 queries. Fix it with a JOIN, an IN query that fetches all customers at once, or the ORM's eager loading.

**sql-012**: An index is not used when a function wraps the column (WHERE LOWER(email) = ...), when types do not match, when the query starts with a wildcard (LIKE '%abc'), or when the table is so small or the match so common that a full scan is cheaper. Use an expression index or rewrite the condition.

**sql-013**: A deadlock in a database occurs when two transactions each hold a row lock the other needs. The database detects it and aborts one transaction, which the application should retry. Reduce them by updating rows in a consistent order and keeping transactions short.

**sql-014**: SQL joins on many rows can be done as nested loop (good for small inputs with an index), hash join (builds a hash table of one side, good for large unsorted inputs) or merge join (both sides sorted). The planner chooses based on table statistics.

**sql-015**: A CTE (WITH clause) names a subquery so a long query is easier to read. A view stores a query under a name. A materialized view stores the result on disk and must be refreshed, which makes repeated heavy reports fast but can be stale.

**sql-016**: SQL versus NoSQL: relational databases give joins, transactions and a strict schema, and suit related data like orders and users. NoSQL stores (document, key-value, wide-column) scale horizontally and have flexible schemas, but usually give weaker joins and weaker transaction guarantees.

**sql-017**: Replication copies data from a primary database to replicas. Replicas serve read traffic and act as backups for failover, but with asynchronous replication a read may return slightly old data (replication lag), so reads right after a write may need to go to the primary.

**sql-018**: Soft delete marks a row as deleted (a deleted_at column) instead of removing it, keeping history and allowing undo. The costs are that every query must filter deleted rows, unique constraints get harder, and personal data may still need real deletion for privacy rules.

**sql-019**: Database migrations are versioned scripts that change the schema in a repeatable way. For zero downtime, change in steps: add the new nullable column, deploy code that writes both, backfill old rows, switch reads, and only then drop the old column.


## Python DSA

**dsa-007**: Prefix sums store the running total up to each index, so the sum of any subarray is prefix[j] - prefix[i]. To find the longest subarray with sum zero, keep a hash map from prefix sum to its first index; if the same sum appears again, the part in between adds to zero.

**dsa-008**: Big-O describes how running time or memory grows with input size n, ignoring constants. O(1) constant, O(log n) halving each step (binary search), O(n) one pass, O(n log n) good sorting, O(n^2) nested loops over the input. Always state time and extra space separately.

**dsa-009**: A stack is last-in first-out and fits matching brackets, undo, and depth-first traversal. A queue is first-in first-out and fits breadth-first search and task scheduling. In Python use a list as a stack and collections.deque as a queue, because list.pop(0) is O(n).

**dsa-010**: A heap (priority queue) gives the smallest or largest item in O(1) and insert or remove in O(log n). Use heapq in Python. It solves top-K problems: keep a min-heap of size K, and the root is always the K-th largest.

**dsa-011**: Detecting a cycle in a linked list: use two pointers, slow moves one step and fast moves two. If they ever meet there is a cycle; if fast reaches the end there is none. It uses O(n) time and O(1) space, unlike storing visited nodes in a set.

**dsa-012**: A trie (prefix tree) stores strings character by character so words with a shared prefix share nodes. Lookup and prefix search cost O(length of the word), independent of how many words are stored. It suits autocomplete and spell checking.

**dsa-013**: Quick sort picks a pivot and partitions values smaller and larger; it is O(n log n) on average, O(n^2) in the worst case, and sorts in place. Merge sort splits, sorts halves and merges; it is always O(n log n), stable, but needs O(n) extra space. Python's sort is Timsort, stable and O(n log n).

**dsa-014**: Dynamic programming solves a problem by combining answers to overlapping subproblems and storing them. To design one: define the state, write the recurrence, set the base cases, then choose memoization or a bottom-up table. Example: the coin change minimum-coins problem.

**dsa-015**: A binary search tree keeps smaller values left and larger right, giving O(log n) search when balanced but O(n) if it degenerates into a list. Self-balancing trees (AVL, red-black) keep the height logarithmic. An in-order traversal of a BST returns values in sorted order.

**dsa-016**: Hash table collisions happen when two keys map to the same slot. Chaining keeps a list per slot; open addressing probes for another free slot. When the load factor gets high the table resizes and rehashes, so a single insert can occasionally cost O(n) though the average is O(1).

**dsa-017**: Dijkstra's algorithm finds shortest paths from one source in a graph with non-negative edge weights. It repeatedly takes the closest unvisited node from a min-heap and relaxes its edges, running in O((V + E) log V). Negative weights need Bellman-Ford.

**dsa-018**: Backtracking builds a solution step by step and undoes a step when it leads to a dead end. It fits permutations, subsets, N-queens and sudoku. Pruning impossible branches early is what keeps it from checking every combination.

**dsa-019**: Union-find (disjoint set) tracks which elements belong to the same group, with find and union operations. With path compression and union by rank each operation is nearly constant time. It is used to count connected components and in Kruskal's minimum spanning tree.

**dsa-020**: Python gotchas in coding interviews: mutable default arguments (def f(x, items=[])) are shared between calls; copying a list of lists with list.copy() is shallow; recursion depth is limited to about 1000 by default; and integers do not overflow.


## System Design

**sysdes-007**: A CDN caches static content such as images, scripts and videos on servers close to users, which lowers latency and takes load off the origin. Cache headers and versioned file names control freshness, and purging removes content that must change immediately.

**sysdes-008**: Horizontal scaling adds more machines behind a load balancer; vertical scaling makes one machine bigger. Horizontal scaling needs stateless servers, with sessions kept in a shared store, but avoids a single machine limit and a single point of failure.

**sysdes-009**: A cache stampede happens when a popular cache entry expires and many requests hit the database together. Prevent it with a lock so only one request rebuilds the value, random jitter on expiry times, or refreshing popular keys before they expire.

**sysdes-010**: Cache eviction decides what to remove when the cache is full. LRU removes the least recently used item, LFU the least frequently used, and TTL expires items after a set time. LRU suits most workloads where recent items are likely to be reused.

**sysdes-011**: Microservices split an application into small services that deploy independently, which helps large teams but adds network calls, harder debugging and data consistency problems. A well-structured monolith is usually a better start for a small team.

**sysdes-012**: A circuit breaker stops calling a failing service for a short time and returns a fallback quickly, instead of letting every request wait and time out. After a cool-down it lets a few test requests through, and closes again if they succeed.

**sysdes-013**: Retries with exponential backoff wait longer after each failure (1s, 2s, 4s) and add random jitter so many clients do not retry together. Only retry idempotent operations or those protected by an idempotency key, and set a maximum number of attempts.

**sysdes-014**: The SLA is a promise to customers about availability, the SLO is the internal target, and the SLI is the measured value, such as the percentage of successful requests. 99.9% availability allows about 8.8 hours of downtime a year; 99.99% allows about 53 minutes.

**sysdes-015**: Eventual consistency means that after a write, replicas may briefly return old data but will all converge to the same value if no new writes arrive. It lets systems stay available and fast across regions, at the cost of readers sometimes seeing stale data.

**sysdes-016**: Designing a rate limiter: keep a counter per user in a fast shared store such as Redis, use a token bucket or sliding window, and make the check-and-increment atomic. Decide whether to fail open or closed if the store is down, and return 429 when the limit is reached.

**sysdes-017**: The database should not be the queue. For background jobs such as sending emails, put a message on a queue and let workers process it, with retries and a dead-letter queue for messages that keep failing. This keeps web requests fast.

**sysdes-018**: Observability uses logs (what happened), metrics (numbers over time such as latency and error rate) and traces (the path of one request across services). Alert on symptoms users feel, such as error rate and p99 latency, not on every internal fluctuation.

**sysdes-019**: Percentile latency: p50 is the median, p99 is the value 99% of requests are faster than. Averages hide slow outliers, and a page that makes many calls feels the slowest ones, so p95 and p99 matter more than the mean.


## Python

**py-001**: A list comprehension builds a list in one expression; a generator expression uses parentheses and produces items one at a time, using almost no memory. Use a generator when you only loop once over a large sequence, and a list when you need indexing or several passes.

**py-002**: A decorator is a function that takes a function and returns a wrapped one, adding behaviour such as logging, timing, caching or access checks without changing the original code. Use functools.wraps so the wrapped function keeps its name and docstring.

**py-003**: Lists are mutable and tuples are not, so tuples can be dictionary keys and are safe to share. Sets hold unique values with O(1) membership checks. Dictionaries keep insertion order since Python 3.7.

**py-004**: A context manager (with statement) guarantees cleanup even if an error occurs, such as closing a file or releasing a lock. Write one with a class that has __enter__ and __exit__, or with the contextlib.contextmanager decorator around a generator.

**py-005**: Type hints (def f(x: int) -> str) document intent and let tools such as mypy find errors before running. They are not enforced at runtime. Pydantic uses them to validate real data at runtime, which is why FastAPI relies on it.

**py-006**: Python passes references to objects. Reassigning a parameter inside a function does not change the caller's variable, but mutating a mutable object (appending to a list) does. Use copy.deepcopy when you need an independent copy of nested data.

**py-007**: Virtual environments keep each project's packages separate so versions do not conflict. Pin exact versions in requirements.txt or a lock file so every machine and the production server install the same code.

**py-008**: Exceptions: catch specific exceptions, never a bare except that hides bugs. Use finally for cleanup, raise ... from e to keep the original cause, and let unexpected errors propagate to one place that logs them.

**py-009**: dataclasses generate __init__, __repr__ and equality for classes that mostly hold data. frozen=True makes instances immutable. Use Pydantic instead when data comes from outside and must be validated.

**py-010**: The difference between == and is: == compares values, is compares object identity. Use is only for None checks (x is None). Small integers and some strings may be reused by Python, so is gives surprising results on them.


## OS and Networking

**os-001**: A process is a running program with its own memory; a thread is a unit of execution inside a process. A context switch saves one thread's state and loads another's, which costs time, so a very large number of threads can slow a system down.

**os-002**: Virtual memory gives each process its own address space, mapped to physical memory in pages. If memory is full, the OS swaps pages to disk; heavy swapping (thrashing) makes a system extremely slow. Running out of memory in a container can trigger the out-of-memory killer.

**os-003**: TCP is reliable and ordered: it uses a handshake, acknowledgements and retransmission, which adds latency. UDP sends packets with no guarantee and is faster, which suits video calls, games and DNS. HTTP/3 runs over QUIC, which is built on UDP.

**os-004**: What happens when you type a URL: the browser resolves the domain through DNS to an IP address, opens a TCP connection, performs the TLS handshake for HTTPS, sends the HTTP request, the server responds, and the browser renders the page. Each step can be cached or reused.

**os-005**: HTTPS uses TLS to encrypt traffic and prove the server's identity with a certificate signed by a trusted authority. It protects against eavesdropping and tampering on the network, but not against bugs in the website itself.

**os-006**: DNS turns names into IP addresses using a chain of resolvers and cached answers. Each record has a TTL that says how long it may be cached, so DNS changes spread slowly. An A record maps a name to an IPv4 address, a CNAME maps a name to another name.

**os-007**: CORS is a browser rule that blocks a web page from reading responses from a different origin unless that server allows it with Access-Control-Allow-Origin headers. It protects users in the browser; it does not protect your API from other clients such as curl.

**os-008**: File descriptors represent open files and network sockets. Each process has a limit; a server that does not close connections or files eventually fails with 'too many open files'. Use context managers or connection pools to close them reliably.

**os-009**: WebSockets keep one connection open so server and client can send messages at any time, which suits chat and live updates. Server-sent events stream updates one way from the server over normal HTTP and are simpler when the client only listens, as when streaming an LLM response.

**os-010**: A reverse proxy such as Nginx sits in front of application servers to terminate TLS, serve static files, compress responses, and balance load. Behind a proxy, the app sees the proxy's IP unless it reads the X-Forwarded-For header, which matters for rate limiting.


## Git and Deployment

**dev-001**: git merge joins two branches and keeps both histories with a merge commit. git rebase replays your commits on top of another branch for a straight history, but rewrites commits, so never rebase commits others already pulled.

**dev-002**: A Docker image is a read-only package of an application and its dependencies; a container is a running instance of it. Containers share the host kernel, so they start faster and are lighter than virtual machines. Multi-stage builds keep the final image small by leaving build tools behind.

**dev-003**: Never commit secrets such as API keys. Keep them in environment variables or a secret manager, add .env to .gitignore, and rotate any key that was ever pushed, because it stays in Git history after deletion.

**dev-004**: Environment variables configure an app differently for development and production without changing code (the twelve-factor approach). Validate them at startup and fail fast with a clear message; a stray newline or space in a value can silently break requests.

**dev-005**: A health check endpoint lets the platform know the app is running. A liveness check says the process is alive; a readiness check says it can serve traffic, for example the database connection works. Platforms use them to restart or route around failing instances.

**dev-006**: Blue-green deployment runs the new version beside the old one and switches traffic over, so rollback is instant. A canary release sends a small percentage of users to the new version first and watches errors before sending everyone.

**dev-007**: Free-tier hosting often sleeps idle apps, so the first request after idle is slow (a cold start), and small memory limits can kill the process. Plan for this with health checks, lazy loading of large models, and smaller memory settings.


## Security

**sec-001**: SQL injection happens when user input is placed inside a query string. Use parameterized queries or an ORM so input is always treated as data, never as SQL. Escaping by hand is error-prone.

**sec-002**: Store passwords with a slow, salted hash such as bcrypt or argon2, never plain text or a fast hash like MD5. bcrypt only uses the first 72 bytes of a password, so reject or pre-hash longer input.

**sec-003**: A JWT is a signed token containing user claims. The server verifies the signature without a database lookup, which is fast, but a token cannot be revoked before it expires unless you keep a deny list. Use short lifetimes with refresh tokens, and keep the signing secret private.

**sec-004**: SSRF (server-side request forgery): when your server fetches a URL supplied by a user, an attacker can point it at internal addresses such as 127.0.0.1 or cloud metadata services. Resolve the host, block private ranges, check every redirect, and limit response size.

**sec-005**: XSS (cross-site scripting) is an attacker's script running in another user's browser. Prevent it by escaping output, using frameworks that escape by default, and setting a Content-Security-Policy. CSRF tricks a logged-in browser into sending a request; defend with SameSite cookies or anti-CSRF tokens.

**sec-006**: OAuth 2.0 with Google login: the user is redirected to Google, approves, and Google redirects back with a code your server exchanges for tokens. Check the state parameter to stop login CSRF, and require a verified email before linking to an existing account.

**sec-007**: Prompt injection is when text in user input or a retrieved document tells the LLM to ignore its instructions. Reduce the risk by separating instructions from data, telling the model that the data is only content, limiting what actions the model may take, and checking outputs. It cannot be fully eliminated.


## Machine Learning

**ml-006**: Overfitting means a model memorizes training data and does poorly on new data: training error is low and validation error is high. Remedies include more data, a simpler model, regularization, dropout, early stopping, and cross-validation to detect it.

**ml-007**: Train, validation and test sets have different jobs: train to fit the model, validation to choose settings, and test only once at the end to estimate real performance. Tuning on the test set leaks information and makes the final number too optimistic.

**ml-008**: Accuracy is misleading on imbalanced data: a model that always predicts the majority class can get 99% accuracy and find nothing. Use precision, recall, F1 or area under the precision-recall curve, and look at the confusion matrix.

**ml-009**: Tokens are the pieces of text an LLM reads and writes, often parts of words. Cost, speed and the context window are all measured in tokens, and a model cannot use more text than its context window allows, so long documents must be chunked or summarized.

**ml-010**: Temperature controls randomness in LLM output. Near 0 the model picks the most likely tokens, giving repeatable results that suit grading and extraction; higher values give more varied text for creative tasks. Even at 0, outputs can still differ slightly between calls.

**ml-011**: RAG chunking: chunks that are too large dilute the match and waste context, chunks that are too small lose meaning. Typical chunks are a few hundred tokens with a small overlap, split on natural boundaries such as paragraphs or headings.

**ml-012**: Dense retrieval embeds the query and documents as vectors and finds the nearest ones by meaning, so it matches paraphrases. BM25 matches exact words, which is better for names, codes and rare terms. Hybrid search combines both because each fails where the other works.

**ml-013**: Reciprocal rank fusion (RRF) merges several ranked lists by giving each document the sum of 1/(k + rank) over the lists it appears in. It needs no score normalization, because it uses only rank positions, and a document ranked well in either list rises.

**ml-014**: A cross-encoder reranker reads the query and a document together and outputs a relevance score, which is more accurate than comparing separate embeddings, but slower because it runs once per candidate. So it is applied only to the few dozen candidates from a first-stage search.

**ml-015**: Retrieval quality is measured with a labelled test set: Hit@k asks whether a correct document is in the top k results, and MRR rewards ranking the correct one higher. Measure retrieval separately from the final answer, so you know which stage is failing.

**ml-016**: Hallucination is when an LLM states something false with confidence. Reduce it by grounding answers in retrieved documents, instructing the model to say when the context does not contain the answer, asking for citations, and validating structured output.

**ml-017**: Fine-tuning changes a model's weights on your examples and is good for style, format and narrow tasks. RAG adds knowledge at query time without training, is easier to update, and can cite sources. Prompting alone is the cheapest first step; try it before the others.

**ml-018**: Evaluating an LLM judge: score a set of answers by hand or with a trusted reference, compare the judge's scores, report agreement and average gap, check that repeated runs agree, and test adversarial answers such as prompt injection. LLM judges can be too generous and sensitive to wording.

**ml-019**: Structured output means forcing an LLM to return JSON that matches a schema, then validating it with a library such as Pydantic and retrying with the error message if it fails. This turns free text into data that code can rely on.

**ml-020**: Agents and workflows: in a fixed workflow the code decides the order of steps; in an agent the model chooses the next action. LangGraph models a workflow as a graph of nodes with shared state, and supports pausing for human input and resuming from saved checkpoints.

**ml-021**: Embedding similarity is usually measured with cosine similarity, which compares the angle between vectors and ignores their length. An approximate nearest neighbour index such as HNSW finds close vectors quickly without comparing against every vector.

**ml-022**: Gradient descent updates model weights in the direction that lowers the loss. The learning rate sets the step size: too large and training diverges, too small and it is slow. Mini-batches use a small random sample per step to make updates fast and noisy.


## Behavioral

**behav-006**: For 'tell me about yourself', give a 60-90 second answer: present role or background, two or three relevant achievements or projects, and why this role. Do not read out your resume or start from childhood.

**behav-007**: For 'what is your greatest weakness', name a real, work-related weakness that you are actively improving, and give a concrete step you took and its effect. Avoid fake weaknesses like 'I work too hard' and anything that disqualifies you for the role.

**behav-008**: When asked about a project, explain the problem, your specific role, the technical decisions and why you made them, a number or result, and what you would change. Be ready to say which parts you wrote and which were AI-assisted, and to explain any line of code.

**behav-009**: If you do not know an answer in an interview, say so, then show how you would reason toward it: state what you do know, make an assumption out loud, and ask a clarifying question. Guessing confidently and being wrong costs more trust than an honest 'I am not sure'.

**behav-010**: For salary questions as a fresher, research the market range for the role and city, give a range rather than one number, and tie it to the role, not personal needs. If asked first, it is fine to say you would like to learn the full responsibilities and the company's range.

**behav-011**: Good questions to ask the interviewer show interest in the work: what the first three months look like, how the team reviews code and tests, what a successful new joiner does differently, and what the biggest technical challenge is. Do not ask only about leave and salary.
