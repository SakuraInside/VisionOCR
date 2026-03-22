/**
 * Тонкий HTTP-шлюз (C++): внешний порт → Python Paddle backend.
 * API-совместим с ocr_server.py: GET /health, POST /ocr
 *
 * Окружение:
 *   OCR_LISTEN_PORT   — слушать (по умолчанию 5555)
 *   PADDLE_BACKEND_HOST — хост Python (127.0.0.1)
 *   PADDLE_BACKEND_PORT — порт Python (5556)
 */
#include <httplib.h>

#include <cstdlib>
#include <iostream>
#include <string>

static std::string getenv_str(const char *key, const char *fallback) {
  const char *v = std::getenv(key);
  return (v && v[0]) ? std::string(v) : std::string(fallback);
}

static int getenv_int(const char *key, int fallback) {
  const char *v = std::getenv(key);
  if (!v || !v[0]) return fallback;
  return std::atoi(v);
}

int main() {
  const int listen_port = getenv_int("OCR_LISTEN_PORT", 5555);
  const std::string backend_host = getenv_str("PADDLE_BACKEND_HOST", "127.0.0.1");
  const int backend_port = getenv_int("PADDLE_BACKEND_PORT", 5556);

  httplib::Server svr;
  svr.set_read_timeout(3600, 0);
  svr.set_write_timeout(3600, 0);

  auto proxy_get_health = [&](const httplib::Request &, httplib::Response &res) {
    httplib::Client cli(backend_host.c_str(), backend_port);
    cli.set_connection_timeout(3, 0);
    cli.set_read_timeout(30, 0);
    auto r = cli.Get("/health");
    if (!r) {
      res.status = 502;
      res.set_content(R"({"error":"backend_unreachable","engine":"gateway"})", "application/json");
      return;
    }
    res.status = r->status;
    auto ct = r->get_header_value("Content-Type");
    if (!ct.empty()) res.set_header("Content-Type", ct.c_str());
    res.body = r->body;
  };

  auto proxy_post_ocr = [&](const httplib::Request &req, httplib::Response &res) {
    httplib::Client cli(backend_host.c_str(), backend_port);
    cli.set_connection_timeout(10, 0);
    cli.set_read_timeout(3600, 0);
    cli.set_write_timeout(3600, 0);
    auto r = cli.Post("/ocr", req.body, "application/json");
    if (!r) {
      res.status = 502;
      res.set_content(R"({"error":"backend_unreachable","engine":"gateway"})", "application/json");
      return;
    }
    res.status = r->status;
    auto ct = r->get_header_value("Content-Type");
    if (!ct.empty()) res.set_header("Content-Type", ct.c_str());
    res.body = r->body;
  };

  svr.Get("/health", proxy_get_health);
  svr.Post("/ocr", proxy_post_ocr);

  std::cout << "[VisionOCRGateway] http://127.0.0.1:" << listen_port << " -> "
            << backend_host << ":" << backend_port << std::endl;

  if (!svr.listen("127.0.0.1", listen_port)) {
    std::cerr << "[VisionOCRGateway] listen failed (port busy?)\n";
    return 1;
  }
  return 0;
}
