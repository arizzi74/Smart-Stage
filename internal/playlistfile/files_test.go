package playlistfile

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"smartstage/internal/app"
	"smartstage/internal/dmxino"
	"smartstage/internal/model"
	"smartstage/internal/platform"
)

func TestSaveReplacesOnlySelectedRegularFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "Show.smartstage.json")
	if err := saveFile(path, []byte("first")); err != nil {
		t.Fatal(err)
	}
	if err := saveFile(path, []byte("replacement")); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil || string(data) != "replacement" {
		t.Fatal("Failed to replace the selected file:", err)
	}
	for _, invalid := range []string{"relative.json", filepath.Join(dir, "media.mp3"), dir} {
		if err := saveFile(invalid, []byte("bad")); err == nil {
			t.Fatal("Accepted invalid destination:", invalid)
		}
	}
	if runtime.GOOS != "windows" {
		alias := filepath.Join(dir, "Link.smartstage.json")
		if err := os.Symlink(path, alias); err != nil {
			t.Fatal(err)
		}
		if err := saveFile(alias, []byte("bad")); err == nil {
			t.Fatal("Overwrote a symlink destination")
		}
		if _, err := readFile(alias); err == nil {
			t.Fatal("Read a symlink playlist")
		}
	}
	leftovers, _ := filepath.Glob(filepath.Join(dir, ".smartstage-playlist-*"))
	if len(leftovers) != 0 {
		t.Fatal("Temporary playlist files were left behind")
	}
}

func TestDMXUsesSharedNativeChooserAndRoundTripsConfiguration(t *testing.T) {
	mixer, err := dmxino.Open(t.Context(), t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(mixer.Close)
	chooserID := uint64(0)
	var save bool
	playlistChooserCalled := false
	files := New(testFileService{}, func(uint64, bool) bool { playlistChooserCalled = true; return false }, func() bool { return true })
	t.Cleanup(files.Close)
	files.SetDMX(mixer, func(id uint64, saving bool) bool { chooserID, save = id, saving; return true })
	wait := func() {
		deadline := time.Now().Add(2 * time.Second)
		for time.Now().Before(deadline) {
			status := files.Status()
			if status.Phase == "complete" {
				return
			}
			if status.Phase == "error" {
				t.Fatal(status.Message)
			}
			time.Sleep(5 * time.Millisecond)
		}
		t.Fatal("native file operation did not complete")
	}
	revision := mixer.Settings().Revision
	status, err := files.StartDMX("save", revision)
	if err != nil || !save || chooserID != status.ID || playlistChooserCalled {
		t.Fatalf("export did not select the DMX Save panel: %v", err)
	}
	if _, err := files.Start("save", 1); err == nil || playlistChooserCalled {
		t.Fatal("playlist opened a conflicting file panel")
	}
	path := filepath.Join(t.TempDir(), "Preset.smartstage-dmx.json")
	files.Complete(platform.DesktopPlaylistResult{ID: status.ID, Path: path})
	wait()
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	document, err := dmxino.DecodeConfiguration(f)
	f.Close()
	if err != nil || document.Profile.Name != "default" {
		t.Fatalf("native save produced an invalid DMX configuration: %v", err)
	}
	status, err = files.StartDMX("load", revision)
	if err != nil || save || chooserID != status.ID {
		t.Fatalf("import did not select the DMX Open panel: %v", err)
	}
	files.Complete(platform.DesktopPlaylistResult{ID: status.ID, Path: path})
	wait()
	if settings := mixer.Settings(); settings.Layout.Active != "default (2)" || len(settings.Layout.Profiles) != 2 {
		t.Fatal("native import did not preserve the original configuration")
	}
}

type testFileService struct{}

func (testFileService) ExportPlaylist() (app.PlaylistFile, error) { return app.PlaylistFile{}, nil }
func (testFileService) LoadPlaylist(app.PlaylistLoad) (model.Config, error) {
	return model.Config{}, nil
}
func (testFileService) Snapshot(bool) app.State {
	return app.State{State: "stopped", PlaylistRevision: 1}
}
