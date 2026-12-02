# SerilogViewer

轻量的 Serilog 日志查看器。业务应用通过 Serilog Sink 写入日志，SerilogViewer 复用 Serilog.UI 数据源查询已有日志，并用中文界面展示查询结果和详情。

## 本地运行

1. 安装 .NET 10 SDK。
2. 在 [`appsettings.json`](src/SerilogViewer/appsettings.json) 中配置 `Auth:UserName` 和 `Auth:Password`。本地开发可以在同目录新建 `appsettings.Development.json` 写入这两项，避免把实际凭据提交到 Git。账号或密码为空时，应用无法启动。
3. 将 `ConnectionStrings:SqliteDefaultConnection` 的 `Data Source` 指向已有的 Serilog SQLite 日志库。默认的 `logs.db` 相对于应用内容根目录，本地运行时为 `src/SerilogViewer`。SQLite 连接以只读模式打开。
4. 在仓库根目录运行以下命令。

   ```sh
   dotnet run --project src/SerilogViewer/SerilogViewer.csproj
   ```

5. 打开 [http://localhost:9988/](http://localhost:9988/)，使用配置中的账号登录。查看完毕后，点击日志页的「退出登录」。

默认进入 `/log-viewer`。可按数据源、级别、关键词和时间范围查询，展开日志详情查看异常及附加属性。旧地址 `/logs/` 会跳转到新版。`SerilogUi:RoutePrefix` 用于配置查询 API 和旧地址的前缀。

## 数据源配置

通过 `SerilogUi:Providers` 下各数据源的 `Enabled` 开关选择要查询的数据库。默认启用 SQLite。每个已启用的数据源都需要对应的连接串和与 Serilog Sink 匹配的日志表配置。

| 数据库 | Provider 配置键 | `ConnectionStrings` 配置键 |
| --- | --- | --- |
| SQLite | `Sqlite` | `SqliteDefaultConnection` |
| SQL Server | `SqlServer` | `MsSqlDefaultConnection` |
| PostgreSQL | `PostgreSql` | `PostgreSqlDefaultConnection` |

使用 SQL Server 或 PostgreSQL 时，为查看器配置仅有日志表查询权限的数据库账号。PostgreSQL 的 `SinkType` 还应与写入日志时使用的 Sink 一致。

日志查询失败时，页面会提示检查数据库文件、连接或日志表结构，并显示可用于定位服务端日志的请求编号。

## 构建

在仓库根目录执行 `dotnet build SerilogViewer.slnx`。解决方案文件位于根目录，应用项目及其配置位于 `src/SerilogViewer`。
