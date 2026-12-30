---
title: PCB 走线的 50 Ω
icon: route
knowledge:
  id: si-pcb-trace-impedance
  questions:
    - sipi-transmission-line-model
    - sipi-trace-impedance-factors
    - sipi-source-termination
---

<script setup>
import RelatedQuestions from '../../.vitepress/components/RelatedQuestions.vue'
</script>

# PCB 走线的 50 Ω

板厂说这根走线做到了 50 Ω。拿万用表量一量，从线头到线尾连 1 Ω 都不到。再量走线对地，又是开路。

**这 50 Ω 到底量在哪里？**

先看一根最简单的表层微带线。上面一条铜箔，下面一整层地，中间隔着一层绝缘材料。

![微带线从近端 A 通往远端 B，入射电流沿铜箔向前，入射电压取同一截面上铜箔相对参考面的电压。](./images/pcb-50-microstrip.svg)

断电、两端悬空时，表笔搭在 A、B 两端，量的是这段铜箔的**直流电阻**。假设它长 10 cm、宽 0.254 mm、厚约 0.036 mm，按 [20 ℃ 退火铜的电阻率](https://nvlpubs.nist.gov/nistpubs/legacy/hb/nbshandbook100.pdf#page=17)估算，铜箔本身只有约 0.19 Ω。普通两线表笔的接触电阻都可能影响读数。

要看见 **50 Ω**，得换一个观察角度。给 A 端送入一个快速上升的电压阶跃，趁远端的反射还没回来，同时看 A 点**相对地平面的电压**和**沿铜箔向前的电流**。

如果电压升了 0.5 V，电流相应增加了 10 mA，两者一除，正好是 50 Ω。这就是这根线的**特性阻抗** $Z_0$。

$$
Z_0 = \frac{V^+}{I^+} = \frac{0.5\ \mathrm{V}}{10\ \mathrm{mA}} = 50\ \Omega
$$

这里的加号表示[同一个向前传播的波](https://people.ece.uw.edu/darling/AgilentRFLab/Transmission%20Lines%20and%20Reflected%20Signals.pdf#page=1)。一旦反射波回来，仪器看到的是两个波叠加的结果。再拿总电压除以总电流，就未必能得到 50 Ω 了。

## 1. 开路时，电流去了哪里？

把走线和地平面想成一只展开的电容器。两片导体之间隔着介质，给它们加上电压，就需要搬运电荷。区别在于，走线有长度，电压变化从 A 传到 B 要花时间。

阶跃刚出发时，靠近 A 的一小段先充电。电压变化的最前沿叫作**波前**。波前每向前走一厘米，就又有一厘米的线需要充电。即使 B 端开路，源端也得提供这股[沿线逐段充电的电流](https://rfic.eecs.berkeley.edu/courses/ee117/pdf/lecture2.pdf#page=21)。

给这根 10 cm 的线选一组便于心算的参数。先忽略损耗，假设每厘米有 1.2 pF 电容，波走过一厘米需要 60 ps。下图每格代表一厘米，上下两排分别是信号铜箔和地平面，正负号表示两者积累的电荷。

![阶跃传播的两个瞬间。240 ps 时前 4 cm 充到 0.5 V，再过 60 ps，第 5 cm 也充到 0.5 V。波前右侧仍是 0 V。](./images/pcb-50-wavefront.svg)

从 240 ps 到 300 ps，多充了一格。源端在这段时间里送出了多大的电流？

- 每厘米的电压从 0 升到 0.5 V，需要的电荷为 $1.2\ \mathrm{pF}\times 0.5\ \mathrm{V}=0.6\ \mathrm{pC}$。
- 每 60 ps 送出 0.6 pC，电流就是 $0.6\ \mathrm{pC}/60\ \mathrm{ps}=10\ \mathrm{mA}$。

这就是开头那 10 mA 的来历。电流沿信号线流向波前，回流沿地平面返回源端。两层铜之间的电场正在变化，电荷无须穿过绝缘层。

把同样的线做得长一倍，每厘米需要的电荷和波前走过一厘米的时间都不变。**直流电阻和单程延时都翻倍，特性阻抗保持不变。**

:::: warning ❓ 电容解释了充电，电感在哪儿？ {data-qa}

::: details 💡 <span class="qa-hint">点击查看</span>详细解答
电流沿走线和参考平面构成的回路流动，磁场也会储能。把每单位长度的电感、电容分别记作 $L'$ 和 $C'$。在[均匀无损线模型](https://athena.ecs.csus.edu/~milica/EEE161/lecturenotes/TransmissionLines.pdf#page=14)中，波速为 $v=1/\sqrt{L'C'}$。

在 $\Delta t$ 内，波前推进 $v\Delta t$，新充入的电荷为 $C'v\Delta t\,V^+$。除以 $\Delta t$ 得到 $I^+=C'vV^+$，代入波速就得到

$$
Z_0=\frac{1}{C'v}=\sqrt{\frac{L'}{C'}}
$$

上例取 $L'=3\ \mathrm{nH/cm}$、$C'=1.2\ \mathrm{pF/cm}$，就能同时算出 60 ps/cm 和 50 Ω。真实走线还有导体损耗和介质损耗，完整的[分布参数模型](https://helpfiles.keysight.com/csg/N1930xB/Analyzing/Analyzing_Transmission_Line_Parameters.html)还要加上单位长度串联电阻和并联电导。此时特性阻抗可以是复数，也会随频率变化。
:::
::::

## 2. 近端为何先到半幅？

现在把两端的波形放在一起看。假设信号源的开路电压从 0 跳到 1 V，输出内阻为 50 Ω，B 端依然开路。把单程延时记作 $\tau$，按刚才的假设，$\tau=0.6\ \mathrm{ns}$。

![50 Ω 源驱动远端开路的 50 Ω 线。近端 A 先到 0.5 V，远端 B 在一个单程延时后到 1 V，A 在两个单程延时后才到 1 V。](./images/pcb-50-reflection.svg)

**刚发出时**，源端还收不到来自 B 的任何信息。50 Ω 内阻与 50 Ω 传输线分压，A 点先升到 0.5 V，B 点仍是 0 V。

**0.6 ns 后**，波到达开路端。那里没有电流能流出，反射波的电流恰好抵消入射电流。两个波的电压却同向相加，B 点直接升到 1 V。此刻同一根铜箔上，A 点还是 0.5 V。

**1.2 ns 后**，反射波回到 A，A 点才升到 1 V。源端内阻恰好匹配，回波在这里被吸收。此后整根线都在 1 V，电流归零，又回到了熟悉的直流开路状态。[ADI MT-097 图 4B](https://www.analog.com/media/en/training-seminars/tutorials/MT-097.pdf#page=4)画的就是这种源端端接。

现在只改一件事，在 B 和地之间接一只 50 Ω 电阻。波到达时，0.5 V 加在电阻上，流过的电流刚好是 10 mA。电压、电流都满足负载要求，[没有反射波](https://www.ti.com/lit/an/scaa082a/scaa082a.pdf#page=6)返回。两端最终都停在 0.5 V，终端电阻持续消耗 5 mW 的功率。

实际数字信号有上升和下降时间。按 [ADI 的初筛经验](https://www.analog.com/media/en/training-seminars/tutorials/MT-097.pdf#page=1)，单程延时达到边沿时间的一半时，就该考虑传输线效应。比如 1 MHz 时钟，周期足有 1000 ns，但只要上升时间短到 1 ns，这根延时 0.6 ns 的线就值得仔细看看。

要在板上看清这段 1.2 ns 的台阶，探头和示波器得有多快？可以接着看[示波器上的方波](./oscilloscope-square-wave.md)。

## 3. 为什么偏偏是 50 Ω？

看看射频仪器、同轴电缆和连接器，很多也标着 50 Ω。这个数值的来历，可以从同轴线的几何尺寸说起。

对于外导体内径固定的空气同轴线，改变中心导体的粗细，损耗和功率承受能力各有一个最合适的尺寸。按 [Rohde & Schwarz 的同轴线分析](https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/dl_application/application_notes/1ma99/1MA99_2E_CoaxConnectorHandling.pdf#page=16)，单位长度损耗最低时约为 77 Ω，功率承受能力最大时约为 30 Ω。50 Ω 是两者之间一个广泛采用的折中。

到了 PCB 上，设计者更关心通道能否接得上。一根 50 Ω 的同轴线经过连接器进入板内，如果 PCB 这段也保持在 50 Ω 附近，就能减少阻抗突变引起的反射。

具体目标由接口决定。例如 [TI 的 FPD-Link 同轴通道布局指南](https://www.ti.com/lit/pdf/SLAAET6#page=5)要求单端走线控制在 50 Ω ±5%。换成别的接口，应重新查相应规范。[差分信号](./differential-signaling-lvds.md)还要考虑两根线之间的耦合。

## 4. 50 Ω 的走线要画多宽？

把第一张图里的板沿垂直于走线的方向切开。先忽略阻焊和旁边的铺铜，看一根孤立的表层微带线。

![微带线横截面。铜箔宽 W 为 10 mil，厚 T 为 1.4 mil，铜箔底面离参考面 H 为 6 mil，介质相对介电常数为 4。](./images/pcb-50-section.svg)

先看图里的 $H$。它从**信号铜箔的底面量到参考铜面的顶面**。一块 1.6 mm 厚的四层板，如果第二层就是完整的地平面，顶层这根线关心的是它到第二层的间距。如果第二层中间开了一条槽，回流得绕多远？可以看看[《PCB 上的电源与地》](./pcb-power-ground.md)里的俯视图。

回想一下每厘米要充多少电。其余条件固定时，线越宽，或者离地平面越近，在相同电压下每厘米要存的电荷就越多。对这种微带线，特性阻抗随之降低。铜厚增加、介质相对介电常数增大，也都会使阻抗降低。[TI 的截面示例](https://www.ti.com/lit/pdf/SLAAET6#page=6)还给出了邻近铺铜的影响。

用 [ADI MT-094 图 2、式 3](https://www.analog.com/media/en/training-seminars/tutorials/mt-094.pdf#page=3)做个估算。$W$、$H$、$T$ 用同一种长度单位，$\varepsilon_r$ 取板材的相对介电常数，$\ln$ 表示自然对数，算出的 $Z_0$ 单位为 Ω。

$$
Z_0 \approx \frac{87}{\sqrt{\varepsilon_r+1.41}}\ln\!\frac{5.98H}{0.8W+T}
$$

图中铜厚取 1.4 mil，$\varepsilon_r=4$。1 mil 是千分之一英寸，10 mil 正好是开头的 0.254 mm。

![两种介质厚度下的阻抗估算曲线。H 为 6 mil 时线宽从 10 减到 9 mil，阻抗从 50.1 升至 53.4 Ω。H 为 7 mil 时，12 mil 线宽约为 50 Ω。](./images/pcb-50-width.svg)

顺着实线看，介质厚 6 mil，线宽 10 mil，算出来约 **50.1 Ω**。如果蚀刻后线宽只剩 9 mil，估值就升到 **53.4 Ω**。对上面那个 ±5% 的例子，上限只有 52.5 Ω，值得请板厂复核。

再沿着 50 Ω 的水平线看。换一家板厂，假如压合后的介质厚度变成 7 mil，原来的 10 mil 线宽就对应约 55.9 Ω。要回到 50 Ω 附近，线宽得改到约 **12 mil**。

::: warning 手算能看出趋势，不能据此判定成品超差
[MT-094 第 4 页](https://www.analog.com/media/en/training-seminars/tutorials/mt-094.pdf#page=4)举了一个很好的反例。同一个接近 50 Ω 的设计，用上面的公式算出来约为 46 Ω。近似公式本身的误差就可能超过设计公差。
:::

## 5. 板厂怎么验这 50 Ω？

下单时，把目标阻抗、公差、信号层和参考层交给板厂，拿实际叠层核对成品线宽、铜厚、压合后的介质厚度、材料参数、阻焊和邻近铺铜。只发一句“按 10 mil 走”，换了叠层就可能得到另一条曲线。

板厂通常会在生产拼板上做一条与目标走线采用相同层次和截面设计的[阻抗测试条（coupon）](https://www.polarinstruments.com/support/cits/AP120.html)，用[时域反射仪（TDR）](https://www.tek.com/en/documents/primer/tdr-test)送入一个快阶跃，根据反射波的幅度和到达时间，读出沿线的阻抗变化。

这和前面的开路阶跃响应是同一个原理。测试时避开接入处和末端的反射，读中间均匀线段的阻抗。测试条可以反映这套叠层和蚀刻工艺的效果。产品上的过孔、焊盘和连接器引入的局部变化，仍要单独看。

再回到开头。把这段 10 cm 的线截短到 5 cm，铜箔的直流电阻约减半。按第 2 节的理想开路模型，近端半幅台阶的**宽度**从 1.2 ns 缩短到 0.6 ns，**高度**仍是 0.5 V。

## 6. 带着波形回看面试题

[英伟达技术一面](https://www.nowcoder.com/discuss/353157116896681984)和[京东物流硬件二面](https://www.nowcoder.com/discuss/353158374080585728)的个人面经都提到了走线阻抗的影响因素。两篇原帖记录了提问，文中的板材参数和波形是为讲解选取的算例。

做最后一道串联匹配题时，先在第 2 节的电路图上找一下，题目给的 50 Ω 究竟标在线上，还是接在 B 点和地之间？

<RelatedQuestions />
