# Sidebar for Karakeep（简体中文）

## Name

Sidebar for Karakeep

## Summary

非官方。在 Firefox 侧边栏浏览、搜索并保存自建 Karakeep 服务器上的书签，支持列表与网格视图、列表、标签，以及会进入待发送队列的离线缓存。

## Description

**非官方作品，与 Karakeep 项目无隶属关系。** Sidebar for Karakeep 是独立的 Firefox 扩展，可与官方的 Karakeep 扩展同时使用。

让你的 Karakeep 书签在 Firefox 侧边栏中随手可得。

**功能**

* 按范围浏览书签：全部、收藏、归档、列表、标签。
* 在侧边栏搜索。联网时由你的 Karakeep 服务器搜索；离线时在本地缓存中匹配标题、网址和标签。
* 单击即可打开书签；中键或 Ctrl+单击（macOS 为 Cmd+单击）会在新标签页打开。
* 列表与网格两种视图，选择会被记住。
* 与 Karakeep 相同的列表（含智能列表）和标签。
* 添加当前标签页，或手动输入网址。
* 离线缓存与待发送队列：加载过的书签会缓存在本地。离线时保存的网页会进入队列并标记为“等待同步”，恢复联网后自动补发。重复发送是安全的，因为 Karakeep 会返回已有的书签。
* 用 Ctrl+D（macOS 为 Cmd+D）保存当前网页。Firefox 内置的“为当前标签页添加书签…”（Bookmark Current Tab…）快捷键优先，要使用本扩展的快捷键，请打开 about:keyboard，在“书签”（Bookmarks）分类找到该项，清除它的按键。结果会以系统通知显示。
* 用 Alt+Shift+K 打开侧边栏。两个快捷键都可在 about:addons 的“管理扩展快捷键”中自定义。
* 调试与审计日志，只保存在本地：记录 API 调用（方法、路径、状态码、耗时，绝不含 API key）和你的操作，可在设置页筛选、导出 JSON 或清除。
* 界面语言跟随 Firefox：英文、繁体中文、简体中文和日文。

**要求**

* 一台可连接的自建 Karakeep 服务器，以及在 Karakeep 中创建的 API key（Settings > API Keys）。
* 桌面版 Firefox 140 或更高版本。Firefox for Android 没有侧边栏，不支持。

**设置**

1. 打开扩展的设置页。
2. 填入服务器地址，例如 https://karakeep.example.com（不要加 /api/v1）。
3. 粘贴 API key，点“测试连接”，再点“保存”。

**发送的数据**

本扩展只与你设置的 Karakeep 服务器通信，没有开发者的服务器，没有分析工具，也不使用第三方服务。发往你的服务器的数据有：API key（每次请求的 Authorization 标头）；你保存网页时该页的网址和标题；你在侧边栏搜索框输入的文字；以及读取书签、列表和标签的请求。保存在你浏览器本地的数据有：设置（API key 以明文保存）、书签缓存、离线队列，以及最多 2,000 条日志（日志绝不含 API key）。缩略图和 favicon 取自 Karakeep 中记录的网址，因此 Firefox 可能会连接到那些网站。详情请见隐私政策。

Karakeep 是其项目的商标，本扩展不使用其 Logo。
