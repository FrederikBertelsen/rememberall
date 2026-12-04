using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using RememberAll.src.Data;
using RememberAll.src.Repositories;
using RememberAll.src.Repositories.Interfaces;
using RememberAll.src.Services;
using RememberAll.src.Services.Interfaces;
using RememberAll.src.Entities;
using Microsoft.OpenApi;
using RememberAll.src.Middleware;
using System.IO;

namespace RememberAll;

public partial class Program
{
    private static void Main(string[] args) => CreateWebApplication(args).Run();

    public static WebApplication CreateWebApplication(string[] args)
    {
        var builder = WebApplication.CreateBuilder(args);

        // Persist Data Protection keys so auth cookies remain valid across container restarts.
        // Configure via `DataProtection:KeysPath` (e.g. env var `DataProtection__KeysPath`).
        // In production, default to `/app/keys`.
        var dataProtectionKeysPath = builder.Configuration["DataProtection:KeysPath"];
        if (string.IsNullOrWhiteSpace(dataProtectionKeysPath) && builder.Environment.IsProduction())
            dataProtectionKeysPath = "/app/keys";

        var dataProtectionBuilder = builder.Services
            .AddDataProtection()
            .SetApplicationName("RememberAll");

        if (!string.IsNullOrWhiteSpace(dataProtectionKeysPath))
        {
            Directory.CreateDirectory(dataProtectionKeysPath);
            dataProtectionBuilder.PersistKeysToFileSystem(new DirectoryInfo(dataProtectionKeysPath));
        }

        // Add services to the container.
        builder.Services.AddScoped<IUserRepository, UserRepository>();

        builder.Services.AddScoped<ITodoListRepository, TodoListRepository>();
        builder.Services.AddScoped<ITodoListService, TodoListService>();

        builder.Services.AddScoped<ITodoItemRepository, TodoItemRepository>();
        builder.Services.AddScoped<ITodoItemService, TodoItemService>();

        builder.Services.AddScoped<IListAccessRepository, ListAccessRepository>();
        builder.Services.AddScoped<IListAccessService, ListAccessService>();

        // Edit-presence is ephemeral, in-memory state shared across requests
        builder.Services.AddSingleton(new EditingPresenceStore(
            TimeSpan.FromSeconds(builder.Configuration.GetValue("Presence:TimeoutSeconds", 120))));
        builder.Services.AddScoped<IEditingPresenceService, EditingPresenceService>();

        builder.Services.AddScoped<IInviteRepository, InviteRepository>();
        builder.Services.AddScoped<IInviteService, InviteService>();

        // Auth services
        builder.Services.AddScoped<IPasswordHasher<User>, PasswordHasher<User>>();
        builder.Services.AddScoped<IAuthService, AuthService>();
        builder.Services.AddHttpContextAccessor();
        builder.Services.AddScoped<ICurrentUserService, CurrentUserService>();

        // Health checks
        builder.Services.AddHealthChecks();

        builder.Services.AddControllers();


        // Authentication (cookie-based)
        builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
            .AddCookie(options =>
            {
                options.Cookie.HttpOnly = true;
                options.Cookie.SameSite = SameSiteMode.Lax;
                options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
                options.Events.OnRedirectToLogin = context =>
                {
                    context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                    return Task.CompletedTask;
                };
                options.Events.OnRedirectToAccessDenied = context =>
                {
                    context.Response.StatusCode = StatusCodes.Status403Forbidden;
                    return Task.CompletedTask;
                };
            });

        // Allow SvelteKit dev origin to send cookies
        builder.Services.AddCors(options =>
        {
            options.AddPolicy("Svelte", policy =>
            {
                policy.WithOrigins("http://localhost:5173")
                      .AllowCredentials()
                      .AllowAnyHeader()
                      .AllowAnyMethod();
            });
        });


        // Determine database path based on environment (DATABASE_PATH is a directory)
        var databaseDirectory = builder.Configuration["DATABASE_PATH"];
        var databasePath = !string.IsNullOrWhiteSpace(databaseDirectory)
            ? Path.Combine(databaseDirectory, "app.db")
            : builder.Environment.IsProduction()
                ? "/app/data/app.db"
                : "app.db";
        // Allow overriding the connection (e.g. a throwaway DB for e2e tests)
        var connectionString = builder.Configuration.GetConnectionString("Default")
            ?? $"Data Source={databasePath}";

        builder.Services.AddDbContext<AppDbContext>(options => options.UseSqlite(connectionString));

        builder.Services.AddEndpointsApiExplorer();
        builder.Services.AddSwaggerGen();

        var app = builder.Build();

        if (app.Environment.IsDevelopment())
        {
            app.UseSwagger();

            // Host the Swagger UI at the application's root ("/")
            app.UseSwaggerUI(options =>
            {
                options.SwaggerEndpoint("/swagger/v1/swagger.json", "RememberAll API V1");
                options.RoutePrefix = string.Empty;
            });
        }

        app.UseHttpsRedirection();

        app.UseCors("Svelte");

        app.UseMiddleware<GlobalExceptionMiddleware>();

        app.UseAuthentication();

        app.UseAuthorization();

        app.MapHealthChecks("/api/health");
        app.MapControllers();

        // Ensure database exist and apply any pending migrations on startup
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            try
            {
                // Tests use the in-memory provider, which has no migrations
                if (db.Database.IsRelational())
                    db.Database.Migrate();
                else
                    db.Database.EnsureCreated();
            }
            catch (Exception ex)
            {
                app.Logger.LogError(ex, "An error occurred while migrating the database.");
                throw;
            }
        }

        return app;
    }
}