const superagent = require("superagent");
const { request, upload } = require("../src/client");
const { BASE_URL } = require("../src/config");
const { expectJson, expectError } = require("../src/assertions");
const { unique } = require("../src/fixtures");

const fixtures = [
  {
    extension: "txt",
    mime: "text/plain",
    bytes: Buffer.from(`Plain text ${unique("file")}`, "utf8"),
  },
  {
    extension: "png",
    mime: "image/png",
    bytes: Buffer.from(
      "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489",
      "hex",
    ),
  },
  {
    extension: "jpg",
    mime: "image/jpeg",
    bytes: Buffer.from("ffd8ffe000104a46494600010100000100010000ffd9", "hex"),
  },
  {
    extension: "pdf",
    mime: "application/pdf",
    bytes: Buffer.from(
      "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n",
      "ascii",
    ),
  },
];

describe("file upload and byte-exact download", () => {
  test.each(fixtures)(
    "uploads $extension and downloads identical bytes and metadata",
    async (fixture) => {
      const filename = `${unique("jest-file")}.${fixture.extension}`;
      const response = await upload({
        buffer: fixture.bytes,
        filename,
        contentType: fixture.mime,
      });
      expectJson(response, 201);
      expect(response.body.file).toEqual({
        id: expect.any(String),
        filename,
        mime: fixture.mime,
        size: fixture.bytes.length,
      });

      const download = await request(
        "get",
        `/api/files/${response.body.file.id}/download`,
        {
          responseType: "buffer",
        },
      );
      expect(download.status).toBe(200);
      expect(download.headers["content-type"]).toContain(fixture.mime);
      expect(download.headers["content-disposition"]).toContain("attachment");
      expect(download.headers["content-disposition"]).toContain(filename);
      expect(Buffer.isBuffer(download.body)).toBe(true);
      expect(download.body.equals(fixture.bytes)).toBe(true);
    },
  );

  test("a file larger than 1 MiB returns 413", async () => {
    const response = await upload({
      buffer: Buffer.alloc(1024 * 1024 + 1, 1),
      filename: `${unique("too-large")}.txt`,
      contentType: "text/plain",
    });
    expectError(response, 413);
  });

  test("unsupported MIME/extension returns 415", async () => {
    const response = await upload({
      buffer: Buffer.from("not executable"),
      filename: `${unique("unsupported")}.exe`,
      contentType: "application/octet-stream",
    });
    expectError(response, 415);
  });

  test("multipart request without file returns 400", async () => {
    const response = await superagent
      .post(`${BASE_URL}/api/files/upload`)
      .ok(() => true)
      .timeout(60000)
      .field("description", "file field intentionally absent");
    expectError(response, 400);
  });

  test("empty text file is accepted with size zero and downloads zero bytes", async () => {
    const filename = `${unique("empty")}.txt`;
    const response = await upload({
      buffer: Buffer.alloc(0),
      filename,
      contentType: "text/plain",
    });
    expectJson(response, 201);
    expect(response.body.file.size).toBe(0);
    const download = await request(
      "get",
      `/api/files/${response.body.file.id}/download`,
      {
        responseType: "buffer",
      },
    );
    expect(download.status).toBe(200);
    expect(download.body).toHaveLength(0);
  });

  test("unknown file id returns 404 Error", async () => {
    const response = await request("get", "/api/files/__missing__/download");
    expectError(response, 404);
  });
});
