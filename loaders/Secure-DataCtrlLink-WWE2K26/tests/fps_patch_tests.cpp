#include "fps_patch.hpp"

#include <iostream>
#include <stdexcept>

namespace {
void require(bool condition, const char *message) {
    if (!condition) throw std::runtime_error(message);
}
} // namespace

int main() try {
    using namespace secure_dcl;

    require(evaluate_entrance_fps_patch(kEntranceFpsRecordHeadValue, kEntranceFpsStockValue) ==
                FpsPatchDecision::apply,
            "stock record must be patched");
    require(evaluate_entrance_fps_patch(kEntranceFpsRecordHeadValue, kEntranceFpsTargetValue) ==
                FpsPatchDecision::already,
            "an already patched field must not be rewritten");
    require(evaluate_entrance_fps_patch(kEntranceFpsRecordHeadValue, 30) == FpsPatchDecision::mismatch,
            "an unexpected field value must be rejected");
    require(evaluate_entrance_fps_patch(0, kEntranceFpsStockValue) == FpsPatchDecision::mismatch,
            "a different record head must be rejected");
    require(evaluate_entrance_fps_patch(0x43D53400, kEntranceFpsStockValue) == FpsPatchDecision::mismatch,
            "a near-miss record head must be rejected");
    require(kEntranceFpsTargetValue == 60, "the target must be 60");
    require(kEntranceFpsFieldRva - kEntranceFpsRecordHeadRva == 4,
            "the field must be the second dword of the record");

    std::cout << "PASS: entrance 60 FPS anchor guard accepts stock, skips patched, rejects other builds\n";
    return 0;
} catch (const std::exception &error) {
    std::cerr << "FAIL: " << error.what() << '\n';
    return 1;
}
