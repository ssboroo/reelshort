package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// The desktop sidecar rotates its port, instance and credentials together.
// Trust only its own published loopback origin. No browser-supplied destinations.
type otBinding struct {
	ManagedBy                                    string
	Host                                         string
	Port                                         int
	Origin, MCPURL, Instance, MCPToken, APIToken string
}
type otRequest struct {
	Name    string         `json:"name"`
	Args    map[string]any `json:"args"`
	Session string         `json:"session"`
}

var otTools = map[string]bool{
	"list_models": true, "create_project": true, "batch_build_workflow": true,
	"get_canvas": true, "open_preview": true, "run_workflow": true, "list_jobs": true,
	"cancel_job": true, "stitch_video": true,
}
var clipName = regexp.MustCompile("^assets/videos/rainy-[a-f0-9-]{36}[.]mp4$")
var projectName = regexp.MustCompile("^[A-Za-z0-9_-]{1,120}$")
var otHTTP = &http.Client{
	Transport:     &http.Transport{Proxy: nil, DisableKeepAlives: true, ResponseHeaderTimeout: 60 * time.Minute},
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func otRuntime() (otBinding, error) {
	var b otBinding
	path := os.Getenv("OPENTV_RUNTIME_PATH")
	if path == "" {
		home := os.Getenv("OPENTV_HOME")
		if home == "" {
			u, err := os.UserHomeDir()
			if err != nil {
				return b, err
			}
			home = filepath.Join(u, ".opentv")
		}
		path = filepath.Join(home, "runtime.json")
	}
	buf, err := os.ReadFile(path)
	if err != nil {
		return b, err
	}
	if err = json.Unmarshal(buf, &b); err != nil {
		return b, err
	}
	if b.Host != "127.0.0.1" || b.Port < 1 || b.Port > 65535 || b.Origin != "http://127.0.0.1:"+strconv.Itoa(b.Port) || b.MCPURL != b.Origin+"/mcp" || b.Origin == origin {
		return b, errors.New("invalid OpenTV address")
	}
	switch b.ManagedBy {
	case "desktop-sidecar":
		if b.Instance == "" || b.MCPToken == "" {
			return b, errors.New("missing OpenTV desktop binding")
		}
	case "server":
		b.MCPToken = ""
		b.APIToken = ""
	default:
		return b, errors.New("unknown OpenTV mode")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2500*time.Millisecond)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "HEAD", b.Origin+"/api/health?media=0", nil)
	resp, err := otHTTP.Do(req)
	if err != nil {
		return b, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 || resp.Header.Get("X-OpenTV-Instance") != b.Instance {
		return b, errors.New("stale OpenTV instance")
	}
	return b, nil
}
func otAllowed(input otRequest) bool {
	if input.Name == "init" {
		return input.Session == ""
	}
	if !projectName.MatchString(input.Session) {
		return false
	}
	if input.Name == "ready" || input.Name == "close" || input.Name == "tools" {
		return true
	}
	if input.Name == "movie" {
		id, _ := input.Args["projectId"].(string)
		file, _ := input.Args["path"].(string)
		return projectName.MatchString(id) && clipName.MatchString(file)
	}
	if !otTools[input.Name] {
		return false
	}
	for _, field := range []string{"rootDir", "replaceExisting", "all", "audioPaths"} {
		if _, ok := input.Args[field]; ok {
			return false
		}
	}
	if input.Name == "run_workflow" {
		ids, _ := input.Args["nodeIds"].([]any)
		if len(ids) == 0 || len(ids) > 30 || input.Args["expectedRevision"] == nil || input.Args["idempotencyKey"] == nil {
			return false
		}
	}
	return true
}
func otBridge(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != "POST" || r.Host != address || r.Header.Get("Origin") != origin || r.Header.Get("X-Rainy-Studio") != "1" || r.Header.Get("Content-Type") != "application/json" {
		http.Error(w, "Forbidden", 403)
		return
	}
	var input otRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 512<<10)).Decode(&input); err != nil || !otAllowed(input) {
		http.Error(w, "Invalid OpenTV request", 400)
		return
	}
	b, err := otRuntime()
	if err != nil {
		http.Error(w, "OpenTV unavailable", 503)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Minute)
	defer cancel()
	if input.Name == "movie" {
		target := b.Origin + "/api/projects/" + input.Args["projectId"].(string) + "/assets/file?path=" + url.QueryEscape(input.Args["path"].(string))
		req, _ := http.NewRequestWithContext(ctx, "GET", target, nil)
		if b.APIToken != "" {
			req.Header.Set("X-OpenTV-Token", b.APIToken)
		}
		resp, err := otHTTP.Do(req)
		if err != nil {
			http.Error(w, "OpenTV asset unavailable", 502)
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode != 200 || !strings.HasPrefix(resp.Header.Get("Content-Type"), "video/mp4") {
			http.Error(w, "No MP4", 404)
			return
		}
		w.Header().Set("Content-Type", "video/mp4")
		io.Copy(w, resp.Body)
		return
	}
	method := "POST"
	data := map[string]any{"jsonrpc": "2.0", "id": strconv.FormatInt(time.Now().UnixNano(), 10)}
	switch input.Name {
	case "init":
		data["method"] = "initialize"
		data["params"] = map[string]any{"protocolVersion": "2025-03-26", "capabilities": map[string]any{}, "clientInfo": map[string]any{"name": "rainy-reel-movie", "version": "2.1.0"}}
	case "ready":
		data["method"] = "notifications/initialized"
		delete(data, "id")
	case "tools":
		data["method"] = "tools/list"
	case "close":
		method = "DELETE"
	default:
		data["method"] = "tools/call"
		data["params"] = map[string]any{"name": "opentv_" + input.Name, "arguments": input.Args}
	}
	payload, err := json.Marshal(data)
	if err != nil {
		http.Error(w, "Bad request", 400)
		return
	}
	if method == "DELETE" {
		payload = nil
	}
	req, _ := http.NewRequestWithContext(ctx, method, b.MCPURL, bytes.NewReader(payload))
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Content-Type", "application/json")
	if b.MCPToken != "" {
		req.Header.Set("Authorization", "Bearer "+b.MCPToken)
	}
	if input.Session != "" {
		req.Header.Set("Mcp-Session-Id", input.Session)
	}
	result, err := otHTTP.Do(req)
	if err != nil {
		http.Error(w, "OpenTV disconnected", 502)
		return
	}
	defer result.Body.Close()
	if result.StatusCode < 200 || result.StatusCode >= 300 {
		code := result.StatusCode
		if code < 400 {
			code = 502
		}
		http.Error(w, fmt.Sprintf("OpenTV error %d", code), code)
		return
	}
	if sid := result.Header.Get("Mcp-Session-Id"); projectName.MatchString(sid) {
		w.Header().Set("Mcp-Session-Id", sid)
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(result.StatusCode)
	io.Copy(w, io.LimitReader(result.Body, 16<<20))
}
