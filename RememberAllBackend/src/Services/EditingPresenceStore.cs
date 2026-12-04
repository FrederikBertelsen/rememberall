using System.Collections.Concurrent;

namespace RememberAll.src.Services;

/// <summary>
/// In-memory registry of who is currently editing each list.
/// Presence is ephemeral by design: entries expire when heartbeats stop.
/// </summary>
public sealed class EditingPresenceStore(TimeSpan timeout)
{
    private readonly ConcurrentDictionary<Guid, ConcurrentDictionary<Guid, DateTime>> _editorsByList = new();

    public TimeSpan Timeout { get; } = timeout;

    public void Heartbeat(Guid listId, Guid userId, DateTime nowUtc)
    {
        var editors = _editorsByList.GetOrAdd(listId, _ => new ConcurrentDictionary<Guid, DateTime>());
        editors[userId] = nowUtc;
        Prune(listId, nowUtc);
    }

    public void Leave(Guid listId, Guid userId)
    {
        if (!_editorsByList.TryGetValue(listId, out var editors))
            return;

        editors.TryRemove(userId, out _);
        if (editors.IsEmpty)
            _editorsByList.TryRemove(listId, out _);
    }

    public IReadOnlyCollection<Guid> GetActiveEditorIds(Guid listId, DateTime nowUtc)
    {
        Prune(listId, nowUtc);

        return _editorsByList.TryGetValue(listId, out var editors)
            ? editors.Keys.ToArray()
            : [];
    }

    private void Prune(Guid listId, DateTime nowUtc)
    {
        if (!_editorsByList.TryGetValue(listId, out var editors))
            return;

        var cutoff = nowUtc - Timeout;
        foreach (var (userId, lastSeenUtc) in editors)
        {
            if (lastSeenUtc < cutoff)
                editors.TryRemove(userId, out _);
        }

        if (editors.IsEmpty)
            _editorsByList.TryRemove(listId, out _);
    }
}
