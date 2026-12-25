#!/usr/bin/env bash
# Post-deploy verification: the published Pages artifact itself must declare
# the exact CI-tested main SHA and expose the static course entry points.
set -euo pipefail
: "${PAGES_URL:?PAGES_URL must be set}"
: "${VERIFIED_SHA:?VERIFIED_SHA must be set}"
base="${PAGES_URL%/}"
tries="${VERIFY_ATTEMPTS:-20}"
delay="${VERIFY_DELAY_SECONDS:-3}"
for (( i=1; i<=tries; i++ )); do
  observed="$(curl --fail --location --silent --show-error --connect-timeout 5 --max-time 12 \
    "$base/release-sha.txt?verified=$VERIFIED_SHA&attempt=$i" 2>/dev/null || true)"
  if [[ "$observed" == "$VERIFIED_SHA" ]]; then
    for asset in workbench/v8-assessment.html workbench/ee-v8-assessment.js workbench/assets/learning/assessment-v8.js workbench/power-firmware-assessment.html workbench/ee-power-firmware-assessment.js workbench/assets/learning/power-firmware-assessment.js workbench/topology-assessment.html workbench/ee-topology-assessment.js workbench/buck-assessment.html workbench/ee-buck-assessment.js workbench/spi-assessment.html workbench/ee-spi-assessment.js workbench/adc-assessment.html workbench/ee-adc-assessment.js workbench/ee-opamp-assessment.css workbench/opamp-assessment.html workbench/ee-opamp-assessment.js workbench/ee-opamp-assessment.css workbench/assets/learning/opamp-assessment.js workbench/opamp-dc-trainer.html workbench/ee-opamp-dc.css workbench/ee-opamp-dc-entry.js workbench/12_opamp_slew_rate/assets/opamp-dc-trainer.js workbench/12_opamp_slew_rate/assets/opamp-dc-trainer.css workbench/opamp-diagnosis.html workbench/ee-opamp-diagnosis.js workbench/opamp-course.html workbench/ee-opamp-course.css workbench/12_opamp_slew_rate/01_slew_rate.html workbench/12_opamp_slew_rate/02_step_response.html workbench/12_opamp_slew_rate/03_sine_fpbw.html workbench/12_opamp_slew_rate/04_gbw_vs_slew.html workbench/12_opamp_slew_rate/05_settling_time.html workbench/12_opamp_slew_rate/06_datasheet_selection.html \
      index.html escape-html.js guide-loader.js guides/upper-index.js guides/middle-index.js vendor/katex/katex.min.js vendor/katex/katex.min.css backup.html backup.js middle.html advanced.html advanced-models.js digital.html digital-data.js chapter-loader.js chapters/digital-index.js chapters/digital-dctl.js chapters/digital-dmeas.js chapters/digital-demb.js chapters/digital-dprot.js chapters/digital-dloop.js chapters/digital-dsync.js chapters/digital-dseq.js chapters/digital-dfw.js lower.html lower-data.js lower/labs.js chapters/lower-index.js chapters/lower-pfc.js chapters/lower-inv1.js chapters/lower-inv3.js chapters/lower-mlv.js chapters/lower-pv.js chapters/lower-res.js digital/shared/param-lab.js power-firmware-map.html digital-diagrams.js digital/labs.js digital/control/lab.js digital/measure/practice.js digital/embedded/labs.js digital/protect/labs.js \
      workbench/opamp-step.html workbench/opamp-sine.html workbench/ee-opamp.js workbench/ee-opamp.css workbench/12_opamp_slew_rate/assets/opamp.js workbench/12_opamp_slew_rate/assets/opamp.css workbench/adc.html workbench/ee-adc.js workbench/adc-course.html workbench/ee-adc-course.css workbench/index.html workbench/topology.html workbench/ee-host.js \
      workbench/ee-topology-entry.js workbench/assets/learning/workspace-topology-ui.js \
      workbench/assets/learning/model-contracts-v1.json workbench/source-manifest.json workbench/applications.html workbench/ee-applications-entry.js workbench/ee-applications-contract.js workbench/ee-applications.css workbench/assets/learning/topology-application-ui.js workbench/17_power_topology_control/app.js workbench/17_power_topology_control/style.css \
      game/burst/index.html game/burst/main.js game/burst/render.js game/engine/buck-stepper.js game/phase0.html game/phase0.js game/firmware/compiler-worker.js game/firmware/psu.h vendor/clang-licenses/README.txt game/vendor/clang/bundle.js game/vendor/clang/llvm-resources.tar.gz; do
      curl --fail --location --silent --show-error --connect-timeout 5 --max-time 12 \
        "$base/$asset?verified=$VERIFIED_SHA" -o /dev/null
    done
    # The compiler core is about 22 MB, so it gets more time than the small assets.
    curl --fail --location --silent --show-error --connect-timeout 5 --max-time 120 \
      "$base/game/vendor/clang/llvm.core.wasm.gz?verified=$VERIFIED_SHA" -o /dev/null
    echo "::notice::Public Pages artifact and course/workbench assets verified for $VERIFIED_SHA"
    exit 0
  fi
  sleep "$delay"
done
echo "::error::Public Pages release-sha.txt is absent or not the verified SHA ($VERIFIED_SHA)" >&2
exit 1
