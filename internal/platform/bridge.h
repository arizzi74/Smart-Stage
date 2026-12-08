#ifndef SMARTSTAGE_BRIDGE_H
#define SMARTSTAGE_BRIDGE_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
/* All strings are UTF-8. Input strings are copied before the call returns.
 * Returned strings are malloc-owned, released only using ss_free.
 * No Go pointer/callback is retained. Events are polled, not called into Go.
 * init/run own the process main OS thread; all other entries are thread-safe.
 * Exactly one instance exists per process. Stop invalidates generations inline.
 */
char *ss_init(void);
void ss_run(void);
void ss_quit(void);
void ss_free(char *value);
char *ss_devices(void);
char *ss_inspect(const char *path);
char *ss_poll(void);
void ss_start(uint64_t generation, const char *path, const char *audio,
              const char *display, int video);
void ss_stop(uint64_t generation);
void ss_stage(uint64_t generation, const char *display, int enabled);
typedef struct {
    uint64_t id, transport_revision, seek_revision;
    const char *path, *audio;
    int paused;
    double seek_seconds, volume;
} ss_audio_layer;
typedef struct {
    uint64_t revision, generation, foreground_id;
    uint64_t transport_revision, seek_revision;
    const char *foreground_path, *foreground_kind, *image_path;
    const char *background_path, *background_kind, *audio, *display, *background_audio_id;
    int foreground_has_audio, background_audio, stage_enabled, hard_stop;
    int foreground_paused;
    double audio_fade_seconds, visual_fade_seconds, seek_seconds;
    double master_volume, foreground_volume, background_volume;
    int foreground_muted, video_blackout;
    const ss_audio_layer *audio_layers;
    uint32_t audio_layer_count;
} ss_scene_request;
/* Complete, latest-revision-wins scene. All pointed-to strings are copied.
 * Foreground events use foreground_id as generation; stopped uses generation.
 * stage/background-error events include sceneRevision. Foreground events also
 * include transportRevision; paused/playing acknowledge transport application.
 * Seek only when seek_revision changes (zero means no seek). Pausing retains
 * the foreground's audio dominance, source identity and video frame.
 * audio_layers (at most 500) have independent immutable IDs and transports;
 * all layer entries and their strings are copied before ss_scene returns.
 * background_audio is final eligibility, including any foreground suppression.
 * foreground_muted preserves the source/timeline while silencing its sound. */
void ss_scene(const ss_scene_request *request);
#if defined(__APPLE__) || defined(_WIN32)
/* OS UI language preference, narrowed to the first supported language (en/it).
 * The desktop setter is safe before initialization and from worker threads. */
char *ss_system_language(void);
void ss_desktop_language(const char *language);
void ss_desktop_admin(const char *url);
void ss_desktop_error(const char *message);
char *ss_desktop_poll_files(void);
int ss_desktop_files_pending(void);
void ss_desktop_files_result(uint64_t request_id, const char *message);
int ss_desktop_poll_admin_request(void);
int ss_desktop_can_choose_files(void);
int ss_desktop_choose_files(void);
int ss_desktop_can_choose_playlists(void);
int ss_desktop_choose_playlist(uint64_t request_id, int save);
#ifdef __APPLE__
int ss_desktop_choose_dmx(uint64_t request_id, int save);
#endif
char *ss_desktop_take_playlist_result(void);
int ss_desktop_activate_browser(void);
int ss_desktop_has_admin_window(void);
int ss_desktop_show_admin(void);
#endif
#ifdef _WIN32
void ss_desktop_identity(const char *key);
void ss_desktop_log_path(const char *path);
int ss_desktop_reopen(const char *key);
int ss_desktop_poll_quit_request(void);
int ss_desktop_poll_emergency_request(void);
void ss_windows_desktop_shutdown(void);
#endif
#ifdef __cplusplus
}
#endif
#endif
