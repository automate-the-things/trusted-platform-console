# Storage: user guide

> **Status: NORMATIVE** · Scope: the object, key-value, time series, vector and backup pages of the web console · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

These pages work with the data that the platform stores for you.

## Prerequisites

- You are signed in.
- The storage service is enabled on the server. If it is not, the page says so.
- A control that the server does not offer is greyed out, and its tooltip gives the reason. **Download** for an object is the exception: it always looks available. Some controls described here depend on server functions that may not exist yet. See [Troubleshooting](#troubleshooting).

## First run: store a file

1. Open **Data Storage > Object Storage** and choose **Create Bucket**. Use lowercase letters, numbers and hyphens in its name. The form does not check this.
2. Choose **Upload Object**, pick the bucket, a key and a file, then choose **Upload**. An empty key takes the file's name.
3. Select the bucket to see the object. Choose **Download** in its menu to check it.

## Pages

| Page | Address | What you can do |
|---|---|---|
| Object Storage | `/storage/objects` | Create and delete buckets; upload, download and delete objects |
| Key-Value Store | `/storage/kv` | Add, edit and delete entries |
| Time Series | `/storage/timeseries` | Query a metric; delete all of its data |
| Vector Database | `/storage/vector` | Create and delete collections; search by similarity |
| Backup & Restore | `/storage/backup` | Create, restore and delete backups |

## Common tasks

### Create a bucket

You can turn versioning and encryption on when you create it. Encryption is on by default in the form.

### Add a key-value entry

Choose **Add Entry**. Enter a key such as `namespace/my-key`, choose string, JSON or binary (base64), and enter the value. A time to live in seconds is optional. Then choose **Save Entry**. The part before the first `/` groups the entries.

The console does not decode a binary value: the store receives the base64 text as you typed it. Do not edit a binary entry in the console. The form opens with a placeholder, and saving it overwrites the value.

### Query a time series

Choose **Query Data**, enter the metric's name and a time range, and choose **Run Query**. A query always aggregates: the default is the average per hour over the last 24 hours. The dialog shows the first 10 results. The service does not list metrics, so the table shows only the ones that you have queried since you opened the page.

### Search vectors

Choose a collection, enter the query vector as a JSON array and say how many results you want.

### Create a backup

Give it a name and choose full, incremental or differential. A description, a storage location and compression are optional. Compression is on by default in the form. Backup schedules are not available yet.

## Troubleshooting

| What you see | What it means |
|---|---|
| "not offered by this server" on restoring or deleting a backup, or on searching or deleting a vector collection | The server has no such function. The console turns the control on when the server offers it |
| "Time series queries is not enabled on this server" in place of the Time Series page | The server offers neither kind of time series query. The page appears when it offers one |
| Only 100 rows | Key-value entries, objects and collections are read up to 100 at a time. Narrow the list with a prefix where the page has one |
| Total objects and size look small | They count the objects that the page has loaded |
