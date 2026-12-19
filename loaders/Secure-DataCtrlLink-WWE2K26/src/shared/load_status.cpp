#include "load_status.hpp"

namespace secure_dcl {
namespace {

LoadStatus g_local_status;
LoadStatus *g_bound_status = nullptr;

} // namespace

LoadStatus &load_status() {
    return g_bound_status ? *g_bound_status : g_local_status;
}

const LoadStatus &current_load_status() {
    return g_bound_status ? *g_bound_status : g_local_status;
}

void bind_load_status(LoadStatus *shared) {
    g_bound_status = shared;
}

void reset_load_status() {
    load_status() = LoadStatus{};
}

void record_addon_loaded() {
    ++load_status().addons_loaded;
}

void record_addon_rejection(const std::string &filename, const std::string &reason) {
    ++load_status().addons_rejected;
    load_status().addon_rejections.push_back(filename + ": " + reason);
}

void record_cak_queued() {
    ++load_status().caks_queued;
}

void record_cak_rejection(const std::string &filename, const std::string &reason) {
    ++load_status().caks_rejected;
    load_status().cak_rejections.push_back(filename + ": " + reason);
}

std::string LoadStatus::summary_line() const {
    std::string line = "Addons " + std::to_string(addons_listed) + " listed, " +
                       std::to_string(addons_loaded) + " loaded, " +
                       std::to_string(addons_rejected) + " rejected; CAKs " +
                       std::to_string(caks_listed) + " listed, " + std::to_string(caks_queued) +
                       " queued, " + std::to_string(caks_rejected) + " rejected; manifest.json " +
                       (manifest_primary_ok ? "ok" : "not ok") + ", manifest.imported.json " +
                       (manifest_imported_ok ? "ok" : "not ok");
    return line;
}

} // namespace secure_dcl
