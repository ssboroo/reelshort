package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestDesktopBinding(t *testing.T) {
	active := "profile"
	calls := 0
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/health" {
			w.Header().Set("X-OpenTV-Instance", active)
			return
		}
		calls++
		if r.Header.Get("Authorization") != "Bearer local-only" || r.URL.Path != "/mcp" {
			t.Error("Unexpected request")
		}
		w.Header().Set("Mcp-Session-Id", "connection")
		w.Write([]byte(`{"result":{"serverInfo":{"name":"opentv"}}}`))
	}))
	defer upstream.Close()
	u, _ := url.Parse(upstream.URL)
	port, _ := strconv.Atoi(u.Port())
	b := map[string]any{"origin": upstream.URL, "port": port, "host": "127.0.0.1", "mcpUrl": upstream.URL + "/mcp", "managedBy": "desktop-sidecar", "instance": "profile", "mcpToken": "local-only"}
	raw, _ := json.Marshal(b)
	path := filepath.Join(t.TempDir(), "runtime.json")
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("OPENTV_RUNTIME_PATH", path)
	request := func(from, payload string) int {
		r := httptest.NewRequest("POST", origin+"/_rainy/opentv", strings.NewReader(payload))
		r.Header.Set("Origin", from)
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-Rainy-Studio", "1")
		w := httptest.NewRecorder()
		otBridge(w, r)
		if strings.Contains(w.Body.String(), "local-only") {
			t.Error("Token exposed")
		}
		return w.Code
	}
	if request("https://example.org", `{"name":"init"}`) != 403 {
		t.Fatal("Cross origin request")
	}
	if request(origin, `{"name":"import_asset","session":"a"}`) != 400 {
		t.Fatal("Unexpected tool")
	}
	if request(origin, `{"name":"init"}`) != 200 {
		t.Fatal("Cannot connect")
	}
	active = "changed"
	if request(origin, `{"name":"init"}`) != 503 || calls != 1 {
		t.Fatal("Unexpected stale instance request")
	}
}
