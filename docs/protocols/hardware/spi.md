---
title: SPI 通信协议
knowledge:
  id: bus-spi
  questions:
    - xinkailai-mcu-round2-spi-multi-slave-004
    - xinkailai-mcu-round2-dual-mcu-spi-protocol-008
    - fpga-spi-sampling-edges
---

<script setup>
import RelatedQuestions from '../../.vitepress/components/RelatedQuestions.vue'
</script>

# SPI 总线标准

SPI（Serial Peripheral Interface）由摩托罗拉开发。常见的四线 SPI 用同一个时钟同步收发。若单接每颗芯片都正常，轮流访问却偶尔读错第一个字节，抓波形时要从上一颗芯片撤销片选开始看。

## 信号线定义

它通常依赖四根线通信：
- **SCLK (Serial Clock)**: 由主设备生成的时钟信号。
- **MOSI (Master Out Slave In)**: 主设备发送数据给从设备。
- **MISO (Master In Slave Out)**: 从设备发送数据给主设备。
- **CS 或 SS (Chip Select / Slave Select)**: 激活某个特定的从设备，通常低电平有效。

## 与 I2C 的对比

<div class="static-tables">

| 对比维度 | I2C | SPI |
| --- | --- | --- |
| 传输速度 | 标准模式最高 100 kbit/s，高速模式最高 3.4 Mbit/s | 按双方时序和板级延迟确定 SCLK 上限 |
| 信号线 | SDA、SCL 两根 | 常见四线接法每多一个独立从机就多一根 CS |
| 通信方式 | 双向共用 SDA，分时收发 | MOSI、MISO 分开，可同时收发 |
| 设备选择 | 按地址寻址，支持多主机仲裁 | 通常由一个主机分配片选，菊花链需器件支持 |

</div>

在 [I²C](./i2c.md) 上，接收方可以在第 9 个时钟应答。SPI 没有统一的应答位，主机给足时钟、收到一个字节，也可能只是读到了悬空的 MISO。

## 从片选开始数时钟沿

先看 CS 有效前 SCLK 的空闲电平（CPOL）。离开空闲电平的是第一个边沿，回到空闲电平的是第二个。CPHA 决定每个周期在哪个边沿采样。

<div class="static-tables">

| 模式 | CPOL / CPHA | SCLK 空闲 | 采样沿 | 换位沿 |
| --- | --- | --- | --- | --- |
| 0 | 0 / 0 | 低 | 第一个，上升 | 下降 |
| 1 | 0 / 1 | 低 | 第二个，下降 | 上升 |
| 2 | 1 / 0 | 高 | 第一个，下降 | 上升 |
| 3 | 1 / 1 | 高 | 第二个，上升 | 下降 |

</div>

模式 0 和 3 都在上升沿采样，首位的准备时机却不同。FPGA 写采集芯片时，CPHA 为 0 要在首个边沿前放好 MOSI 首位，CPHA 为 1 可在首个边沿推出首位。读回时还要算上从机输出延迟和 MISO 的回程时间。

假设模式 0 的芯片要求 CS 拉低到首沿至少 15 ns，数据建立时间至少 5 ns。若引脚处首沿在第 20 ns，MOSI 到第 17 ns 才稳定，片选时间合格，数据却只提前了 3 ns。应提前送数或推迟首沿，并复查采样后的保持时间。只降低后续时钟频率，首位仍可能出错。

边沿定义见 [AMD PG153 v3.2 的 Clocking](https://docs.amd.com/r/en-US/pg153-axi-quad-spi/Clocking-SPI-Clock-Phase-and-Polarity-Control?contentId=klhtgnfIepoBcO1MA52RPQ) 和 [ADI《Introduction to SPI Interface》表 1、图 2～5](https://www.analog.com/en/resources/analog-dialogue/articles/introduction-to-spi-interface.html)。具体时间查目标芯片的时序表。

## 多从机切换时谁在驱动 MISO

1. 逐个接入从机，比较单独访问和 A、B 交替访问。复位期间保持各 CS 无效，抓取两根 CS、SCLK 和 MISO，排除片选重叠。
2. 等 A 最后一位发完并满足片选保持时间，再撤销 CS。按 A 的最大输出关断时间留出空隙。所有片选无效时切换模式、位序和频率，等 SCLK 稳定在 B 的空闲电平，再选中 B。软件互斥要覆盖这整个过程。
3. 若加大间隔仍失败，查 A 在未选中时能否进入高阻。分析仪上恒为高电平，既可能是弱上拉，也可能是 A 主动驱高。结合器件手册和隔离 A 前后的波形判断，降速复测时也检查电平转换器和走线延迟。

例如 [ESP-IDF v6.1.1 的 ESP32 SPI Slave Driver，Restrictions and Known Issues 第 3 项](https://docs.espressif.com/projects/esp-idf/en/v6.1.1/esp32/api-reference/peripherals/spi_slave.html#restrictions-and-known-issues) 指出，ESP32 作从机时即使 CS 无效也可能继续驱动 MISO。此时可用片选控制三态缓冲器或分开总线，延长片选间隔无法解除持续驱动。

## 两个 MCU 怎样分帧

假设双方约定一次 CS 有效传 32 字节，模式 1，最高位先行，主机提供 256 个时钟。以下是自定义帧的例子，双方还要约定最高频率、超时和复位后的握手。

| 字节偏移 | 字段 | 接收检查 |
| --- | --- | --- |
| 0～3 | 版本、类型、序号、有效长度，各 1 字节 | 版本和类型受支持，长度不超过 26 |
| 4～29 | 负载，未用部分补零 | 只取有效长度，填充也参与校验 |
| 30～31 | CRC-16，高字节先发 | 覆盖字节 0～29，双方约定同一多项式、初值、反射及最终异或规则 |

从机先备好收发缓冲区，再置 READY。主机等就绪后选中从机。若 CS 提前撤销或时钟数不符，丢弃该帧，在下次片选时从头计数。固定边界内的负载可以包含任意字节，无需按帧头转义。

全双工允许同时移位，但从机收到完整命令后才算得出的结果，要等下一次事务。约定一次只留一个待答请求，从机重新置 READY 后，主机发占位字节读回结果并核对序号。READY 或响应超时应有界退出，重试沿用原序号，从机对重复请求返回缓存结果，避免重复执行。任一端复位后先重新握手，清掉旧事务再复用序号。

<RelatedQuestions />
