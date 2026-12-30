// 独立于页面声明和生成索引，避免两处同时漏掉练习时检查仍通过。
export const practiceArticles = [
  {
    path: '/protocols/hardware/spi.html', id: 'bus-spi', bus: 'spi',
    questions: ['xinkailai-mcu-round2-spi-multi-slave-004', 'xinkailai-mcu-round2-dual-mcu-spi-protocol-008', 'fpga-spi-sampling-edges']
  },
  {
    path: '/protocols/hardware/i2c.html', id: 'bus-i2c', bus: 'i2c',
    questions: ['xinkailai-mcu-round2-i2c-bus-recovery-005', 'linux-i2c-errors']
  },
  {
    path: '/should-know/si-pi/pcb-trace-impedance.html', id: 'si-pcb-trace-impedance',
    questions: ['sipi-transmission-line-model', 'sipi-trace-impedance-factors', 'sipi-source-termination']
  },
  {
    path: '/should-know/si-pi/oscilloscope-square-wave.html', id: 'si-oscilloscope-square-wave',
    questions: ['nova-probe-bandwidth-019', 'sipi-probe-capacitive-loading']
  },
  {
    path: '/should-know/si-pi/ac-coupling.html', id: 'si-ac-coupling',
    questions: ['huarui-hardware-round2-pcie-link-debug-008', 'allwinner-usb-disconnect-013']
  },
  {
    path: '/should-know/si-pi/differential-signaling-lvds.html', id: 'si-differential-signaling',
    questions: ['allwinner-mipi-signal-005', 'huarui-hardware-round2-pcie-link-debug-008', 'sipi-mode-conversion']
  },
  {
    path: '/should-know/si-pi/pre-emphasis-de-emphasis.html', id: 'si-emphasis',
    questions: ['huarui-hardware-round2-high-speed-interfaces-014', 'sipi-eye-closure']
  },
  {
    path: '/should-know/si-pi/pcb-power-ground.html', id: 'pi-pcb-power-ground',
    questions: ['power-converter-selection-001', 'nova-layer-reduction-022', 'sipi-dc-drop-remote-sense']
  },
  {
    path: '/should-know/si-pi/chip-power-delivery.html', id: 'pi-chip-power-delivery',
    questions: ['sipi-target-impedance', 'sipi-bypass-loop', 'sipi-capacitor-antiresonance']
  }
]
