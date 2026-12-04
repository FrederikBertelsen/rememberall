using FluentAssertions;
using RememberAll.src.Services;

namespace RememberAllBackend.Tests.Unit.Services;

public class EditingPresenceStoreTests
{
    private static readonly TimeSpan Timeout = TimeSpan.FromMinutes(2);
    private readonly EditingPresenceStore _store = new(Timeout);
    private readonly DateTime _t0 = new(2026, 1, 1, 12, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Heartbeat_MakesEditorActive()
    {
        var listId = Guid.NewGuid();
        var userId = Guid.NewGuid();

        _store.Heartbeat(listId, userId, _t0);

        _store.GetActiveEditorIds(listId, _t0).Should().ContainSingle().Which.Should().Be(userId);
    }

    [Fact]
    public void Heartbeat_RefreshesEditor_BeforeTimeout()
    {
        var listId = Guid.NewGuid();
        var userId = Guid.NewGuid();

        _store.Heartbeat(listId, userId, _t0);
        _store.Heartbeat(listId, userId, _t0 + TimeSpan.FromSeconds(90));

        _store.GetActiveEditorIds(listId, _t0 + TimeSpan.FromSeconds(150))
            .Should().ContainSingle().Which.Should().Be(userId);
    }

    [Fact]
    public void GetActiveEditorIds_PrunesEditor_AfterTimeout()
    {
        var listId = Guid.NewGuid();
        var userId = Guid.NewGuid();

        _store.Heartbeat(listId, userId, _t0);

        _store.GetActiveEditorIds(listId, _t0 + Timeout + TimeSpan.FromSeconds(1))
            .Should().BeEmpty();
    }

    [Fact]
    public void Leave_RemovesEditor()
    {
        var listId = Guid.NewGuid();
        var userId = Guid.NewGuid();

        _store.Heartbeat(listId, userId, _t0);
        _store.Leave(listId, userId);

        _store.GetActiveEditorIds(listId, _t0).Should().BeEmpty();
    }

    [Fact]
    public void Leave_OnlyRemovesRequestingUser()
    {
        var listId = Guid.NewGuid();
        var userA = Guid.NewGuid();
        var userB = Guid.NewGuid();

        _store.Heartbeat(listId, userA, _t0);
        _store.Heartbeat(listId, userB, _t0);
        _store.Leave(listId, userA);

        _store.GetActiveEditorIds(listId, _t0).Should().ContainSingle().Which.Should().Be(userB);
    }

    [Fact]
    public void Editors_AreScopedPerList()
    {
        var list1 = Guid.NewGuid();
        var list2 = Guid.NewGuid();
        var user = Guid.NewGuid();

        _store.Heartbeat(list1, user, _t0);

        _store.GetActiveEditorIds(list2, _t0).Should().BeEmpty();
    }

    [Fact]
    public void GetActiveEditorIds_PrunesOnlyStaleEditors()
    {
        var listId = Guid.NewGuid();
        var staleUser = Guid.NewGuid();
        var activeUser = Guid.NewGuid();

        _store.Heartbeat(listId, staleUser, _t0);
        _store.Heartbeat(listId, activeUser, _t0 + TimeSpan.FromSeconds(100));

        var active = _store.GetActiveEditorIds(listId, _t0 + TimeSpan.FromSeconds(150));

        active.Should().ContainSingle().Which.Should().Be(activeUser);
    }
}
