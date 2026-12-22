// Desktop shell for the local edition. Build after npm run build.
package main

import (
	"embed"
	"fmt"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sync/atomic"
	"time"
)

//go:embed dist
var assets embed.FS

const address = "127.0.0.1:41739"
const origin = "http://" + address

func launch() error {
	for _, key := range []string{"ProgramFiles(x86)", "ProgramFiles", "LocalAppData"} {
		base := os.Getenv(key)
		if !filepath.IsAbs(base) {
			continue
		}
		edge := filepath.Join(base, "Microsoft", "Edge", "Application", "msedge.exe")
		if _, err := os.Stat(edge); err == nil {
			if err = exec.Command(edge, "--app="+origin, "--window-size=1380,900").Start(); err == nil {
				return nil
			}
		}
	}
	return exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "rundll32.exe"), "url.dll,FileProtocolHandler", origin).Start()
}
func main() {
	mime.AddExtensionType(".js", "text/javascript")
	mime.AddExtensionType(".webmanifest", "application/manifest+json")
	mime.AddExtensionType(".webp", "image/webp")
	mime.AddExtensionType(".mp4", "video/mp4")
	mime.AddExtensionType(".woff2", "font/woff2")
	view, err := fs.Sub(assets, "dist")
	if err != nil {
		panic(err)
	}
	files := http.FileServer(http.FS(view))
	listener, err := net.Listen("tcp", address)
	if err != nil {
		client := http.Client{Timeout: 2 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
		r, e := client.Get(origin + "/_rainy")
		if e == nil {
			defer r.Body.Close()
			if r.Header.Get("Rainy-Desktop") == "2" && runtime.GOOS == "windows" {
				launch()
				return
			}
		}
		panic(err)
	}
	var last atomic.Int64
	last.Store(time.Now().Unix())
	server := &http.Server{ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 60 * time.Second}
	server.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/_rainy/opentv" {
			last.Store(time.Now().Unix())
			otBridge(w, r)
			return
		}
		if r.Host != address || (r.Method != "GET" && r.Method != "HEAD") {
			http.Error(w, "Invalid request", 400)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Cross-Origin-Resource-Policy", "same-origin")
		if r.URL.Path == "/_rainy" {
			last.Store(time.Now().Unix())
			w.Header().Set("Rainy-Desktop", "2")
			w.WriteHeader(204)
			return
		}
		files.ServeHTTP(w, r)
	})
	go func() {
		for range time.Tick(time.Minute) {
			if time.Now().Unix()-last.Load() > 300 {
				server.Close()
				return
			}
		}
	}()
	fmt.Println(origin)
	if runtime.GOOS == "windows" {
		if err = launch(); err != nil {
			panic(err)
		}
	}
	if err = server.Serve(listener); err != nil && err != http.ErrServerClosed {
		panic(err)
	}
}
