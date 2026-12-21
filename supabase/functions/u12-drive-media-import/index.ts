// Retired: the U12 pilot now streams private Google Drive originals through
// the access-controlled u12-drive-media function. No media is copied to Storage.
Deno.serve((request) => new Response(
  JSON.stringify({ error: "This importer is retired. Deploy and use u12-drive-media instead." }),
  { status: 410, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } }
));
