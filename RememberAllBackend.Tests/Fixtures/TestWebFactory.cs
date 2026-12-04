using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using RememberAll;
using RememberAll.src.Data;

namespace RememberAllBackend.Tests.Fixtures;

public class TestWebFactory(string databaseName = "TestDb") : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.ConfigureServices(services =>
        {
            // Remove SQLite database configuration (options + EF Core's provider config)
            services.RemoveAll<DbContextOptions<AppDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<AppDbContext>>();

            // Replace with in-memory database for fast, isolated tests
            services.AddDbContext<AppDbContext>(options => options.UseInMemoryDatabase(databaseName));
        });

        builder.ConfigureLogging(logging => logging.ClearProviders());
    }
}
